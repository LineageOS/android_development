#include <EGL/egl.h>
#include <GLES2/gl2.h>
#include <android/input.h>
#include <android/log.h>
#include <android/native_activity.h>
#include <android/native_window.h>
#include <android_native_app_glue.h>
#include <math.h>
#include <stdbool.h>
#include <string.h>

#define LOGI(...)                                                              \
  ((void)__android_log_print(ANDROID_LOG_INFO, "DesktopCaptionCompat",         \
                             __VA_ARGS__))

struct engine {
  struct android_app *app;
  EGLDisplay display;
  EGLSurface surface;
  EGLContext context;
  int32_t width;
  int32_t height;
  bool color_toggle;
};

static void draw_rect(int x, int y, int w, int h, float r, float g, float b) {
  glScissor(x, y, w, h);
  glClearColor(r, g, b, 1.0f);
  glClear(GL_COLOR_BUFFER_BIT);
}

static void draw_circle(int cx, int cy, int radius, float r, float g, float b) {
  glClearColor(r, g, b, 1.0f);
  for (int y = cy - radius; y <= cy + radius; y++) {
    int dx = (int)(sqrt(radius * radius - (y - cy) * (y - cy)));
    if (dx > 0) {
      glScissor(cx - dx, y, dx * 2, 1);
      glClear(GL_COLOR_BUFFER_BIT);
    }
  }
}

static void engine_draw_frame(struct engine *engine) {
  if (engine->display == NULL)
    return;
  glEnable(GL_SCISSOR_TEST);
  draw_rect(0, 0, engine->width, engine->height, 0.15f, 0.15f, 0.15f);

  int radius = 100;
  int cy = engine->height - radius;
  draw_circle(engine->width / 2, cy, radius, 1.0f, 0.0f, 0.0f);

  if (engine->color_toggle) {
    draw_rect(engine->width / 2 - 25, cy - 25, 50, 50, 1.0f, 1.0f, 1.0f);
  }
  glDisable(GL_SCISSOR_TEST);
  eglSwapBuffers(engine->display, engine->surface);
}

static int engine_init_display(struct engine *engine) {
  const EGLint attribs[] = {EGL_SURFACE_TYPE, EGL_WINDOW_BIT,
                            EGL_BLUE_SIZE,    8,
                            EGL_GREEN_SIZE,   8,
                            EGL_RED_SIZE,     8,
                            EGL_NONE};
  EGLDisplay display = eglGetDisplay(EGL_DEFAULT_DISPLAY);
  eglInitialize(display, 0, 0);
  EGLConfig config;
  EGLint numConfigs;
  eglChooseConfig(display, attribs, &config, 1, &numConfigs);
  EGLint format;
  eglGetConfigAttrib(display, config, EGL_NATIVE_VISUAL_ID, &format);
  ANativeWindow_setBuffersGeometry(engine->app->window, 0, 0, format);
  EGLSurface surface =
      eglCreateWindowSurface(display, config, engine->app->window, NULL);
  const EGLint context_attribs[] = {EGL_CONTEXT_CLIENT_VERSION, 2, EGL_NONE};
  EGLContext context = eglCreateContext(display, config, NULL, context_attribs);
  if (eglMakeCurrent(display, surface, surface, context) == EGL_FALSE) {
    return -1;
  }
  eglQuerySurface(display, surface, EGL_WIDTH, &engine->width);
  eglQuerySurface(display, surface, EGL_HEIGHT, &engine->height);
  engine->display = display;
  engine->context = context;
  engine->surface = surface;
  return 0;
}

static void engine_term_display(struct engine *engine) {
  if (engine->display != EGL_NO_DISPLAY) {
    eglMakeCurrent(engine->display, EGL_NO_SURFACE, EGL_NO_SURFACE,
                   EGL_NO_CONTEXT);
    if (engine->context != EGL_NO_CONTEXT)
      eglDestroyContext(engine->display, engine->context);
    if (engine->surface != EGL_NO_SURFACE)
      eglDestroySurface(engine->display, engine->surface);
    eglTerminate(engine->display);
  }
  engine->display = EGL_NO_DISPLAY;
  engine->context = EGL_NO_CONTEXT;
  engine->surface = EGL_NO_SURFACE;
}

static int32_t engine_handle_input(struct android_app *app,
                                   AInputEvent *event) {
  struct engine *engine = (struct engine *)app->userData;
  if (AInputEvent_getType(event) == AINPUT_EVENT_TYPE_MOTION) {
    int action = AMotionEvent_getAction(event) & AMOTION_EVENT_ACTION_MASK;
    if (action == AMOTION_EVENT_ACTION_DOWN) {
      float y = AMotionEvent_getY(event, 0);
      if (y < 200) {
        engine->color_toggle = !engine->color_toggle;
        engine_draw_frame(engine);
        return 1;
      }
    }
  }
  return 0;
}

static void engine_handle_cmd(struct android_app *app, int32_t cmd) {
  struct engine *engine = (struct engine *)app->userData;
  switch (cmd) {
  case APP_CMD_INIT_WINDOW:
    if (engine->app->window != NULL) {
      engine_init_display(engine);
      engine_draw_frame(engine);
    }
    break;
  case APP_CMD_TERM_WINDOW:
    engine_term_display(engine);
    break;
  case APP_CMD_LOST_FOCUS:
    engine_draw_frame(engine);
    break;
  }
}

void android_main(struct android_app *state) {
  app_dummy();
  struct engine engine;
  memset(&engine, 0, sizeof(engine));
  state->userData = &engine;
  state->onAppCmd = engine_handle_cmd;
  state->onInputEvent = engine_handle_input;
  engine.app = state;

  while (1) {
    int ident;
    int events;
    struct android_poll_source *source;
    while ((ident = ALooper_pollOnce(engine.display == NULL ? -1 : 0, NULL,
                                     &events, (void **)&source)) >= 0) {
      if (source != NULL)
        source->process(state, source);
      if (state->destroyRequested != 0) {
        engine_term_display(&engine);
        return;
      }
    }
    if (engine.display != NULL)
      engine_draw_frame(&engine);
  }
}
