/*
 * Copyright (C) 2018 The Android Open Source Project
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *      http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

package com.example.android.apis.app;

import static android.app.PendingIntent.FLAG_IMMUTABLE;
import static android.app.PendingIntent.FLAG_UPDATE_CURRENT;

import android.app.Activity;
import android.app.ActivityOptions;
import android.app.Flags;
import android.app.PendingIntent;
import android.app.PictureInPictureParams;
import android.app.PictureInPictureUiState;
import android.app.RemoteAction;
import android.content.BroadcastReceiver;
import android.content.ContentResolver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.res.Configuration;
import android.graphics.Rect;
import android.graphics.drawable.Icon;
import android.net.Uri;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.os.ResultReceiver;
import android.util.Rational;
import android.view.Gravity;
import android.view.View;
import android.view.WindowManager;
import android.widget.CompoundButton;
import android.widget.LinearLayout;
import android.widget.RadioGroup;
import android.widget.Switch;
import android.window.OnBackInvokedDispatcher;

import androidx.media3.common.MediaItem;
import androidx.media3.common.MediaMetadata;
import androidx.media3.exoplayer.ExoPlayer;
import androidx.media3.session.MediaSession;
import androidx.media3.ui.PlayerView;

import com.example.android.apis.R;

import java.util.ArrayList;
import java.util.Collections;
import java.util.List;

public class PictureInPicture extends Activity {
    private static final String EXTRA_ENABLE_AUTO_PIP = "auto_pip";
    private static final String EXTRA_ENABLE_SOURCE_RECT_HINT = "source_rect_hint";
    private static final String EXTRA_ENABLE_SEAMLESS_RESIZE = "seamless_resize";
    private static final String EXTRA_ENTER_PIP_ON_BACK = "enter_pip_on_back";
    private static final String EXTRA_CURRENT_POSITION = "current_position";
    private static final String EXTRA_SHOW_WHEN_LOCKED = "show_when_locked";

    private static final int TABLET_BREAK_POINT_DP = 700;

    private static final String ACTION_FAST_FORWARD = "demo.pip.fast_forward";
    private static final String ACTION_REWIND = "demo.pip.rewind";
    private static final String ACTION_PLAY = "demo.pip.play";
    private static final String ACTION_PAUSE = "demo.pip.pause";
    private static final String ACTION_SKIP = "demo.pip.skip";
    private static final String ACTION_LEARN_MORE = "demo.pip.learn_more";
    private final BroadcastReceiver mRemoteActionReceiver = new BroadcastReceiver() {
        @Override
        public void onReceive(Context context, Intent intent) {
            switch (intent.getAction()) {
                case ACTION_FAST_FORWARD:
                    mPlayer.seekTo(mPlayer.getCurrentPosition() + 10000);
                    break;
                case ACTION_REWIND:
                    mPlayer.seekTo(mPlayer.getCurrentPosition() - 10000);
                    break;
                case ACTION_PLAY:
                    mPlayer.play();
                    break;
                case ACTION_PAUSE:
                    mPlayer.pause();
                    break;
                case ACTION_SKIP:
                    setPictureInPictureParams(new PictureInPictureParams.Builder()
                            .setOverlayActions(Collections.emptyList(), null)
                            .build());
                    // This would be reset in onResume, use regular actions after "SKIP" until then.
                    mShouldSupplyOverlayActions = false;
                    break;
                case ACTION_LEARN_MORE:
                    startActivity(new Intent(context, PictureInPicture.class)
                            .setFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
                    break;
            }
        }
    };

    private final androidx.media3.common.Player.Listener mPlayerListener =
            new androidx.media3.common.Player.Listener() {
                @Override
                public void onIsPlayingChanged(boolean isPlaying) {
                    updatePictureInPictureParams();
                }

                @Override
                public void onVideoSizeChanged(androidx.media3.common.VideoSize videoSize) {
                    updatePictureInPictureParams();
                }
            };

    public static final String KEY_ON_STOP_RECEIVER = "on_stop_receiver";
    private final ResultReceiver mOnStopReceiver = new ResultReceiver(
            new Handler(Looper.myLooper())) {
        @Override
        protected void onReceiveResult(int resultCode, Bundle resultData) {
            // Container activity for content-pip has stopped, replace the placeholder
            // with actual content in this host activity.
        }
    };

    private final View.OnLayoutChangeListener mOnLayoutChangeListener =
            (v, oldLeft, oldTop, oldRight, oldBottom, newLeft, newTop, newRight, newBottom) -> {
                updatePictureInPictureParams();
            };

    private final CompoundButton.OnCheckedChangeListener mOnToggleChangedListener =
            (v, isChecked) -> updatePictureInPictureParams();

    private final RadioGroup.OnCheckedChangeListener mOnPositionChangedListener =
            (v, id) -> updateContentPosition(id);

    private LinearLayout mContainer;
    private PlayerView mPlayerView;
    private View mControlGroup;
    private Switch mAutoPipToggle;
    private Switch mSourceRectHintToggle;
    private Switch mSeamlessResizeToggle;
    private Switch mEnterPipOnBackToggle;
    private Switch mShowWhenLockedToggle;
    private RadioGroup mCurrentPositionGroup;
    private RemoteAction mFastForwardAction;
    private RemoteAction mRewindAction;
    private RemoteAction mPlayAction;
    private RemoteAction mPauseAction;
    private RemoteAction mLearnMoreAction;
    private RemoteAction mSkipAction;

    private ExoPlayer mPlayer;
    private MediaSession mMediaSession;
    private int mCurrentVideoResId = R.raw.videoviewdemo_16_9;

    private boolean mShouldSupplyOverlayActions;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        setContentView(R.layout.picture_in_picture);

        // Find views
        mContainer = findViewById(R.id.container);
        mPlayerView = findViewById(R.id.player_view);
        mControlGroup = findViewById(R.id.control_group);
        mAutoPipToggle = findViewById(R.id.auto_pip_toggle);
        mSourceRectHintToggle = findViewById(R.id.source_rect_hint_toggle);
        mSeamlessResizeToggle = findViewById(R.id.seamless_resize_toggle);
        mEnterPipOnBackToggle = findViewById(R.id.enter_pip_on_back);
        mShowWhenLockedToggle = findViewById(R.id.show_when_locked);
        mCurrentPositionGroup = findViewById(R.id.current_position);
        RadioGroup videoSelectionGroup = findViewById(R.id.video_selection);

        // Attach listeners
        mPlayerView.addOnLayoutChangeListener(mOnLayoutChangeListener);
        mAutoPipToggle.setOnCheckedChangeListener(mOnToggleChangedListener);
        mSourceRectHintToggle.setOnCheckedChangeListener(mOnToggleChangedListener);
        mSeamlessResizeToggle.setOnCheckedChangeListener(mOnToggleChangedListener);
        mEnterPipOnBackToggle.setOnCheckedChangeListener(mOnToggleChangedListener);
        mShowWhenLockedToggle.setOnCheckedChangeListener(
                (v, isChecked) -> setShowWhenLocked(isChecked));
        getOnBackInvokedDispatcher().registerOnBackInvokedCallback(
                OnBackInvokedDispatcher.PRIORITY_DEFAULT, () -> {
                    if (mEnterPipOnBackToggle.isChecked()) {
                        enterPictureInPictureMode();
                    } else {
                        finish();
                    }
                });
        mCurrentPositionGroup.setOnCheckedChangeListener(mOnPositionChangedListener);
        videoSelectionGroup.setOnCheckedChangeListener((v, id) -> updateVideoSource(id));
        findViewById(R.id.enter_pip_button).setOnClickListener(v -> enterPictureInPictureMode());
        findViewById(R.id.enter_content_pip_button).setOnClickListener(v -> enterContentPip());

        // Set defaults
        final Intent intent = getIntent();
        mAutoPipToggle.setChecked(intent.getBooleanExtra(EXTRA_ENABLE_AUTO_PIP, false));
        mSourceRectHintToggle.setChecked(
                intent.getBooleanExtra(EXTRA_ENABLE_SOURCE_RECT_HINT, false));
        mSeamlessResizeToggle.setChecked(
                intent.getBooleanExtra(EXTRA_ENABLE_SEAMLESS_RESIZE, false));
        mEnterPipOnBackToggle.setChecked(
                intent.getBooleanExtra(EXTRA_ENTER_PIP_ON_BACK, false));
        mShowWhenLockedToggle.setChecked(
                intent.getBooleanExtra(EXTRA_SHOW_WHEN_LOCKED, false));
        final int positionId = "end".equalsIgnoreCase(
                intent.getStringExtra(EXTRA_CURRENT_POSITION))
                ? R.id.radio_current_end
                : R.id.radio_current_start;
        mCurrentPositionGroup.check(positionId);

        updateLayout(getResources().getConfiguration());
    }

    private void initializePlayer() {
        if (mPlayer == null) {
            mPlayer = new ExoPlayer.Builder(this).build();
            mPlayer.addListener(mPlayerListener);
            mPlayerView.setPlayer(mPlayer);
        }
        if (mMediaSession == null) {
            mMediaSession = new MediaSession.Builder(this, mPlayer).build();
        }

        Uri rawResourceUri = new Uri.Builder()
                .scheme(ContentResolver.SCHEME_ANDROID_RESOURCE)
                .authority(getPackageName())
                .appendPath(String.valueOf(mCurrentVideoResId))
                .build();

        String title = "Video 16:9";
        if (mCurrentVideoResId == R.raw.videoviewdemo_9_16) {
            title = "Video 9:16";
        }

        MediaMetadata metadata = new MediaMetadata.Builder()
                .setTitle(title)
                .build();

        MediaItem mediaItem = new MediaItem.Builder()
                .setUri(rawResourceUri)
                .setMediaMetadata(metadata)
                .build();

        mPlayer.setMediaItem(mediaItem);
        mPlayer.prepare();
        mPlayer.setRepeatMode(ExoPlayer.REPEAT_MODE_ONE);
        mPlayer.setPlayWhenReady(true);
    }

    private void updateVideoSource(int checkedId) {
        if (checkedId == R.id.video_16_9) {
            mCurrentVideoResId = R.raw.videoviewdemo_16_9;
        } else if (checkedId == R.id.video_9_16) {
            mCurrentVideoResId = R.raw.videoviewdemo_9_16;
        }
        initializePlayer();
    }

    @Override
    protected void onStart() {
        super.onStart();
        setupPipActions();
        initializePlayer();
    }

    @Override
    protected void onResume() {
        super.onResume();
        // Re-initialize if the player was released (e.g., if onStop was called)
        if (mPlayer == null) {
            initializePlayer();
        }
        mShouldSupplyOverlayActions = true;
    }

    @Override
    protected void onUserLeaveHint() {
        // Only used when auto PiP is disabled. This is to simulate the behavior that an app
        // supports regular PiP but not auto PiP.
        if (!mAutoPipToggle.isChecked()) {
            enterPictureInPictureMode();
        }
    }

    @Override
    public void onConfigurationChanged(Configuration newConfiguration) {
        super.onConfigurationChanged(newConfiguration);
        updateLayout(newConfiguration);
    }

    @Override
    public void onPictureInPictureModeChanged(boolean isInPictureInPictureMode,
            Configuration newConfig) {
        if (!isInPictureInPictureMode) {
            // When it's about to exit PiP mode, always reset the mImageView position to start.
            // If position is previously set to end, this should demonstrate the exit
            // source rect hint behavior introduced in S.
            mCurrentPositionGroup.check(R.id.radio_current_start);
        }
    }

    @Override
    public void onPictureInPictureUiStateChanged(PictureInPictureUiState pipState) {
        if (pipState.isTransitioningToPip()) {
            mPlayerView.hideController();
        }
    }

    @Override
    protected void onStop() {
        super.onStop();
        unregisterReceiver(mRemoteActionReceiver);
        releasePlayer();
    }

    private void releasePlayer() {
        if (mMediaSession != null) {
            mMediaSession.release();
            mMediaSession = null;
        }
        if (mPlayer != null) {
            mPlayer.removeListener(mPlayerListener);
            mPlayer.release();
            mPlayer = null;
        }
    }

    /**
     * This is what we expect most host Activity would do to trigger content PiP.
     * - Get the bounds of the view to be transferred to content PiP
     * - Construct the PictureInPictureParams with source rect hint and aspect ratio from bounds
     * - Start the new content PiP container Activity with the ActivityOptions
     */
    private void enterContentPip() {
        final Intent intent = new Intent(this, ContentPictureInPicture.class);
        intent.putExtra(KEY_ON_STOP_RECEIVER, mOnStopReceiver);
        final Rect bounds = new Rect();
        mPlayerView.getGlobalVisibleRect(bounds);
        final PictureInPictureParams params = new PictureInPictureParams.Builder()
                .setSourceRectHint(bounds)
                .setAspectRatio(new Rational(bounds.width(), bounds.height()))
                .build();
        final ActivityOptions opts = ActivityOptions.makeLaunchIntoPip(params);
        startActivity(intent, opts.toBundle());
        // Swap the mPlayerView to placeholder content.
    }

    private void updateLayout(Configuration configuration) {
        mPlayerView.addOnLayoutChangeListener(mOnLayoutChangeListener);
        final boolean isTablet = configuration.smallestScreenWidthDp >= TABLET_BREAK_POINT_DP;
        final boolean isLandscape =
                (configuration.orientation == Configuration.ORIENTATION_LANDSCAPE);
        final boolean isPictureInPicture = isInPictureInPictureMode();
        if (isPictureInPicture) {
            setupPictureInPictureLayout();
        } else if (isTablet && isLandscape) {
            setupTabletLandscapeLayout();
        } else if (isLandscape) {
            setupFullScreenLayout();
        } else {
            setupRegularLayout();
        }
    }

    private void setupPipActions() {
        final IntentFilter remoteActionFilter = new IntentFilter();

        // Set "Learn more" action to primary overlay action
        remoteActionFilter.addAction(ACTION_LEARN_MORE);
        final Intent learnMoreIntent = new Intent(ACTION_LEARN_MORE).setPackage(getPackageName());
        mLearnMoreAction = new RemoteAction(
                Icon.createWithResource(this, R.drawable.ic_arrow_outward),
                getString(R.string.action_learn_more),
                getString(R.string.action_learn_more),
                PendingIntent.getBroadcast(this, 0 /* requestCode */, learnMoreIntent,
                        FLAG_UPDATE_CURRENT | FLAG_IMMUTABLE));

        // Set skip action to secondary overlay action
        remoteActionFilter.addAction(ACTION_SKIP);
        final Intent skipIntent = new Intent(ACTION_SKIP).setPackage(getPackageName());
        mSkipAction = new RemoteAction(
                Icon.createWithResource(this, R.drawable.ic_skip_next),
                getString(R.string.action_skip),
                getString(R.string.action_skip),
                PendingIntent.getBroadcast(this, 0 /* requestCode */, skipIntent,
                        FLAG_UPDATE_CURRENT | FLAG_IMMUTABLE));

        remoteActionFilter.addAction(ACTION_FAST_FORWARD);
        final Intent ffIntent = new Intent(ACTION_FAST_FORWARD).setPackage(getPackageName());
        mFastForwardAction = new RemoteAction(
                Icon.createWithResource(this, R.drawable.ic_forward),
                getString(R.string.action_forward),
                getString(R.string.action_forward),
                PendingIntent.getBroadcast(this, 0 /* requestCode */, ffIntent,
                        FLAG_UPDATE_CURRENT | FLAG_IMMUTABLE));

        remoteActionFilter.addAction(ACTION_REWIND);
        final Intent rewindIntent = new Intent(ACTION_REWIND).setPackage(getPackageName());
        mRewindAction = new RemoteAction(
                Icon.createWithResource(this, R.drawable.ic_replay),
                getString(R.string.action_replay),
                getString(R.string.action_replay),
                PendingIntent.getBroadcast(this, 0 /* requestCode */, rewindIntent,
                        FLAG_UPDATE_CURRENT | FLAG_IMMUTABLE));

        remoteActionFilter.addAction(ACTION_PLAY);
        final Intent playIntent = new Intent(ACTION_PLAY).setPackage(getPackageName());
        mPlayAction = new RemoteAction(
                Icon.createWithResource(this, R.drawable.ic_media_play),
                getString(R.string.play),
                getString(R.string.play),
                PendingIntent.getBroadcast(this, 0 /* requestCode */, playIntent,
                        FLAG_UPDATE_CURRENT | FLAG_IMMUTABLE));

        remoteActionFilter.addAction(ACTION_PAUSE);
        final Intent pauseIntent = new Intent(ACTION_PAUSE).setPackage(getPackageName());
        mPauseAction = new RemoteAction(
                Icon.createWithResource(this, R.drawable.ic_media_pause),
                getString(R.string.pause),
                getString(R.string.pause),
                PendingIntent.getBroadcast(this, 0 /* requestCode */, pauseIntent,
                        FLAG_UPDATE_CURRENT | FLAG_IMMUTABLE));

        registerReceiver(mRemoteActionReceiver, remoteActionFilter);
    }

    private void setupPictureInPictureLayout() {
        mControlGroup.setVisibility(View.GONE);
        final LinearLayout.LayoutParams imageLp = new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT,
                LinearLayout.LayoutParams.MATCH_PARENT);
        imageLp.gravity = Gravity.NO_GRAVITY;
        mPlayerView.setLayoutParams(imageLp);
    }

    private void setupTabletLandscapeLayout() {
        mControlGroup.setVisibility(View.VISIBLE);
        exitFullScreenMode();

        final LinearLayout.LayoutParams imageLp = new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT,
                LinearLayout.LayoutParams.WRAP_CONTENT);
        imageLp.gravity = Gravity.NO_GRAVITY;
        enterTwoPaneMode(imageLp);
    }

    private void setupFullScreenLayout() {
        mControlGroup.setVisibility(View.GONE);
        enterFullScreenMode();

        final LinearLayout.LayoutParams imageLp = new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.WRAP_CONTENT,
                LinearLayout.LayoutParams.MATCH_PARENT);
        imageLp.gravity = Gravity.CENTER_HORIZONTAL;
        enterOnePaneMode(imageLp);
    }

    private void setupRegularLayout() {
        mControlGroup.setVisibility(View.VISIBLE);
        exitFullScreenMode();

        final LinearLayout.LayoutParams imageLp = new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT,
                LinearLayout.LayoutParams.WRAP_CONTENT);
        imageLp.gravity = Gravity.NO_GRAVITY;
        enterOnePaneMode(imageLp);
    }

    private void enterOnePaneMode(LinearLayout.LayoutParams imageLp) {
        mContainer.setOrientation(LinearLayout.VERTICAL);

        final LinearLayout.LayoutParams controlLp =
                (LinearLayout.LayoutParams) mControlGroup.getLayoutParams();
        controlLp.width = LinearLayout.LayoutParams.MATCH_PARENT;
        controlLp.height = 0;
        controlLp.weight = 1;
        mControlGroup.setLayoutParams(controlLp);

        imageLp.weight = 0;
        mPlayerView.setLayoutParams(imageLp);
    }

    private void enterTwoPaneMode(LinearLayout.LayoutParams imageLp) {
        mContainer.setOrientation(LinearLayout.HORIZONTAL);

        final LinearLayout.LayoutParams controlLp =
                (LinearLayout.LayoutParams) mControlGroup.getLayoutParams();
        controlLp.width = 0;
        controlLp.height = LinearLayout.LayoutParams.MATCH_PARENT;
        controlLp.weight = 1;
        mControlGroup.setLayoutParams(controlLp);

        imageLp.width = 0;
        imageLp.height = LinearLayout.LayoutParams.WRAP_CONTENT;
        imageLp.weight = 1;
        mPlayerView.setLayoutParams(imageLp);
    }

    private void enterFullScreenMode() {
        // TODO(b/188001699) switch to use insets controller once the bug is fixed.
        final View decorView = getWindow().getDecorView();
        final int systemUiNavigationBarFlags = View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN;
        getWindow().setFlags(WindowManager.LayoutParams.FLAG_FULLSCREEN,
                WindowManager.LayoutParams.FLAG_FULLSCREEN);
        decorView.setSystemUiVisibility(decorView.getSystemUiVisibility()
                | systemUiNavigationBarFlags);
    }

    private void exitFullScreenMode() {
        final View decorView = getWindow().getDecorView();
        final int systemUiNavigationBarFlags = View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN;
        getWindow().clearFlags(WindowManager.LayoutParams.FLAG_FULLSCREEN);
        decorView.setSystemUiVisibility(decorView.getSystemUiVisibility()
                & ~systemUiNavigationBarFlags);
    }

    private void updatePictureInPictureParams() {
        mPlayerView.removeOnLayoutChangeListener(mOnLayoutChangeListener);
        final Rect imageViewRect = new Rect();
        mPlayerView.getGlobalVisibleRect(imageViewRect);
        // bail early if mImageView has not been measured yet
        if (imageViewRect.isEmpty()) return;

        final boolean isPlaying = mPlayer != null && mPlayer.isPlaying();
        final RemoteAction primaryAction = isPlaying ? mPauseAction : mPlayAction;

        final PictureInPictureParams.Builder builder = new PictureInPictureParams.Builder()
                .setAutoEnterEnabled(mAutoPipToggle.isChecked())
                .setSourceRectHint(mSourceRectHintToggle.isChecked()
                        ? new Rect(imageViewRect) : null)
                .setSeamlessResizeEnabled(mSeamlessResizeToggle.isChecked())
                .setAspectRatio(new Rational(imageViewRect.width(), imageViewRect.height()));

        final List<RemoteAction> regularPipActions = new ArrayList<>();
        regularPipActions.add(mRewindAction);
        regularPipActions.add(primaryAction);
        regularPipActions.add(mFastForwardAction);

        if (Flags.enablePipUmoExperience()) {
            builder.setActions(regularPipActions, primaryAction);
        } else {
            builder.setActions(regularPipActions);
        }
        if (Flags.enablePipOverlayActions() && mShouldSupplyOverlayActions) {
            final List<RemoteAction> overlayActions = new ArrayList<>();
            overlayActions.add(mLearnMoreAction);
            overlayActions.add(primaryAction);
            overlayActions.add(mSkipAction);
            builder.setOverlayActions(overlayActions, mLearnMoreAction);
        }
        setPictureInPictureParams(builder.build());
    }

    private void updateContentPosition(int checkedId) {
        mContainer.removeAllViews();
        mPlayerView.addOnLayoutChangeListener(mOnLayoutChangeListener);
        if (checkedId == R.id.radio_current_start) {
            mContainer.addView(mPlayerView, 0);
            mContainer.addView(mControlGroup, 1);
        } else {
            mContainer.addView(mControlGroup, 0);
            mContainer.addView(mPlayerView, 1);
        }
    }
}
