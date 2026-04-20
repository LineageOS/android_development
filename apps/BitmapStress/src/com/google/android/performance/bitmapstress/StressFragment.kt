/*
 * Copyright (C) 2026 The Android Open Source Project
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

package com.google.android.performance.bitmapstress

import android.animation.ObjectAnimator
import android.animation.PropertyValuesHolder
import android.annotation.SuppressLint
import android.app.Notification
import android.app.NotificationManager
import android.content.Context
import android.graphics.BitmapFactory
import android.graphics.drawable.Icon
import android.media.AudioAttributes
import android.media.AudioFocusRequest
import android.media.AudioManager
import android.media.MediaDescription
import android.media.MediaMetadata
import android.media.MediaPlayer
import android.media.session.MediaSession
import android.media.session.PlaybackState
import android.net.Uri
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.view.LayoutInflater
import android.view.View
import android.view.ViewGroup
import android.view.animation.LinearInterpolator
import android.widget.Button
import android.widget.ImageView
import android.widget.ProgressBar
import android.widget.RadioButton
import android.widget.RadioGroup
import android.widget.TextView
import androidx.core.content.FileProvider
import androidx.core.graphics.scale
import androidx.fragment.app.Fragment
import androidx.lifecycle.lifecycleScope
import java.io.File
import java.io.FileOutputStream
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

class StressFragment : Fragment() {

  private var mediaPlayer: MediaPlayer? = null
  private var mediaSession: MediaSession? = null
  private var currentAnimator: ObjectAnimator? = null

  companion object {
    private const val ARG_SCENARIO = "scenario"
    const val SCENARIO_MEDIA = "media"
    const val SCENARIO_MESSAGING = "messaging"
    const val SCENARIO_BIGPIC = "bigpic"
    const val SCENARIO_PERSON = "person"

    private const val PULSE_ANIMATION_DURATION_MS = 2000L
    private const val PULSE_SCALE_START = 1.0f
    private const val PULSE_SCALE_PEAK = 1.05f
    private const val BITMAP_SCALE_LARGE = 2048
    private const val BITMAP_SCALE_XLARGE = 4096
    private const val SCENARIO_LOOP_COUNT = 10
    private const val MEDIA_DURATION_MS = 300000L
    private const val MEDIA_DELAY_MS = 1000L
    private const val SCENARIO_BATCH_DELAY_MS = 200L
    private const val MEDIA_NOTIFICATION_ID = 1
    private const val MESSAGING_NOTIFICATION_BASE_ID = 100
    private const val BIGPIC_NOTIFICATION_BASE_ID = 200
    private const val PERSON_NOTIFICATION_BASE_ID = 300

    fun newInstance(scenario: String): StressFragment {
      val fragment = StressFragment()
      val args = Bundle()
      args.putString(ARG_SCENARIO, scenario)
      fragment.arguments = args
      return fragment
    }
  }

  override fun onCreateView(
    inflater: LayoutInflater,
    container: ViewGroup?,
    savedInstanceState: Bundle?,
  ): View? {
    val root = inflater.inflate(R.layout.fragment_stress_page, container, false)
    val scenario = arguments?.getString(ARG_SCENARIO) ?: ""

    val title = root.findViewById<TextView>(R.id.pageTitle)
    val description = root.findViewById<TextView>(R.id.pageDescription)
    val illustration = root.findViewById<ImageView>(R.id.scenarioIllustration)
    val btn = root.findViewById<Button>(R.id.executeButton)
    val status = root.findViewById<TextView>(R.id.statusText)
    val progress = root.findViewById<ProgressBar>(R.id.evaluationProgressBar)

    when (scenario) {
      SCENARIO_MEDIA -> {
        title.setText(R.string.media_title)
        description.setText(R.string.media_desc)
        illustration.setImageResource(R.drawable.album_art)
        btn.setOnClickListener { runMediaScenario(status, btn, progress) }
      }
      SCENARIO_MESSAGING -> {
        title.setText(R.string.messaging_title)
        description.setText(R.string.messaging_desc)
        illustration.setImageResource(R.drawable.avatar)
        btn.setOnClickListener { runMessagingScenario(status, btn, progress) }
      }
      SCENARIO_BIGPIC -> {
        title.setText(R.string.bigpic_title)
        description.setText(R.string.bigpic_desc)
        illustration.setImageResource(R.drawable.landscape)
        root.findViewById<RadioGroup>(R.id.iconTypeRadioGroup).visibility = View.VISIBLE
        btn.setOnClickListener { runBigPictureScenario(status, btn, progress) }
      }
      SCENARIO_PERSON -> {
        title.setText(R.string.person_title)
        description.setText(R.string.person_desc)
        illustration.setImageResource(R.drawable.avatar)
        root.findViewById<RadioGroup>(R.id.iconTypeRadioGroup).visibility = View.VISIBLE
        btn.setOnClickListener { runPersonScenario(status, btn, progress) }
      }
    }

    return root
  }

  private fun getUriForResource(context: Context, resourceId: Int, fileName: String): Uri {
    val imageDir = File(context.cacheDir, "images")
    imageDir.mkdirs()
    val imageFile = File(imageDir, fileName)

    if (!imageFile.exists() || imageFile.length() == 0L) {
      context.resources.openRawResource(resourceId).use { inputStream ->
        FileOutputStream(imageFile).use { outputStream -> inputStream.copyTo(outputStream) }
      }
    }
    return FileProvider.getUriForFile(
      context,
      "com.google.android.performance.bitmapstress.fileprovider",
      imageFile,
    )
  }

  private fun startPulsingAnimation(view: View?): ObjectAnimator? {
    if (view == null) return null
    return ObjectAnimator.ofPropertyValuesHolder(
        view,
        PropertyValuesHolder.ofFloat("scaleX", PULSE_SCALE_START, PULSE_SCALE_PEAK, PULSE_SCALE_START),
        PropertyValuesHolder.ofFloat("scaleY", PULSE_SCALE_START, PULSE_SCALE_PEAK, PULSE_SCALE_START),
      )
      .apply {
        duration = PULSE_ANIMATION_DURATION_MS
        repeatCount = ObjectAnimator.INFINITE
        interpolator = LinearInterpolator()
        start()
      }
  }

  private fun runMediaScenario(status: TextView, btn: Button, progress: ProgressBar) {
    val illustration = view?.findViewById<ImageView>(R.id.scenarioIllustration)
    currentAnimator?.cancel()
    currentAnimator = startPulsingAnimation(illustration)

    btn.isEnabled = false
    status.visibility = View.VISIBLE
    status.text = getString(R.string.status_initializing_media)
    progress.visibility = View.VISIBLE

    viewLifecycleOwner.lifecycleScope.launch(Dispatchers.Default) {
      val audioManager = requireContext().getSystemService(Context.AUDIO_SERVICE) as AudioManager
      val audioAttributes =
        AudioAttributes.Builder()
          .setUsage(AudioAttributes.USAGE_MEDIA)
          .setContentType(AudioAttributes.CONTENT_TYPE_MUSIC)
          .build()
      val focusRequest =
        AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN)
          .setAudioAttributes(audioAttributes)
          .setAcceptsDelayedFocusGain(true)
          .setOnAudioFocusChangeListener {}
          .build()
      audioManager.requestAudioFocus(focusRequest)

      mediaPlayer?.stop()
      mediaPlayer?.release()
      mediaPlayer = MediaPlayer.create(requireContext(), R.raw.audio_test)
      mediaPlayer?.isLooping = true
      mediaPlayer?.start()

      mediaSession?.release()
      val session = MediaSession(requireContext(), "BitmapStressMediaSession")
      mediaSession = session

      session.setCallback(
        object : MediaSession.Callback() {
          override fun onPlay() {
            mediaPlayer?.start()
            updatePlaybackState(session, PlaybackState.STATE_PLAYING)
          }

          override fun onPause() {
            mediaPlayer?.pause()
            updatePlaybackState(session, PlaybackState.STATE_PAUSED)
          }

          override fun onStop() {
            stopMedia()
          }
        },
        Handler(Looper.getMainLooper()),
      )

      val albumArt = BitmapFactory.decodeResource(resources, R.drawable.album_art)
      val scaledArt = albumArt.scale(BITMAP_SCALE_LARGE, BITMAP_SCALE_LARGE)

      val queue = mutableListOf<MediaSession.QueueItem>()
      for (i in 0 until SCENARIO_LOOP_COUNT) {
        val description =
          MediaDescription.Builder()
            .setMediaId("track_$i")
            .setTitle(
              getString(
                R.string.scenario_media_track_part,
                getString(R.string.scenario_media_track),
                i,
              )
            )
            .setSubtitle(getString(R.string.scenario_media_artist))
            .setIconBitmap(scaledArt)
            .build()
        queue.add(MediaSession.QueueItem(description, i.toLong()))
      }
      session.setQueue(queue)
      session.setQueueTitle(getString(R.string.scenario_media_album))

      val metaBuilder =
        MediaMetadata.Builder()
          .putString(MediaMetadata.METADATA_KEY_ARTIST, getString(R.string.scenario_media_artist))
          .putString(MediaMetadata.METADATA_KEY_ALBUM, getString(R.string.scenario_media_album))
          .putLong(MediaMetadata.METADATA_KEY_DURATION, MEDIA_DURATION_MS)
          .putBitmap(MediaMetadata.METADATA_KEY_ALBUM_ART, scaledArt)

      session.isActive = true

      val notificationManager =
        requireContext().getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager

      for (i in 1..SCENARIO_LOOP_COUNT) {
        val isPlaying = mediaPlayer?.isPlaying == true
        val state = if (isPlaying) PlaybackState.STATE_PLAYING else PlaybackState.STATE_PAUSED

        session.setPlaybackState(
          PlaybackState.Builder()
            .setState(state, mediaPlayer?.currentPosition?.toLong() ?: 0L, 1.0f)
            .setActiveQueueItemId(i.toLong() % SCENARIO_LOOP_COUNT)
            .setActions(
              PlaybackState.ACTION_PLAY or
                PlaybackState.ACTION_PAUSE or
                PlaybackState.ACTION_STOP or
                PlaybackState.ACTION_SKIP_TO_NEXT
            )
            .build()
        )

        session.setMetadata(
          metaBuilder
            .putString(
              MediaMetadata.METADATA_KEY_TITLE,
              getString(
                R.string.scenario_media_track_part,
                getString(R.string.scenario_media_track),
                i,
              ),
            )
            .build()
        )

        val notification =
          Notification.Builder(requireContext(), MainActivity.CHANNEL_ID)
            .setSmallIcon(android.R.drawable.ic_media_play)
            .setContentTitle(getString(R.string.scenario_media_artist))
            .setContentText("${getString(R.string.status_running)} #$i")
            .setLargeIcon(scaledArt)
            .setStyle(
              Notification.MediaStyle()
                .setMediaSession(session.sessionToken)
                .setShowActionsInCompactView(0)
            )
            .build()
        notificationManager.notify(MEDIA_NOTIFICATION_ID, notification)

        withContext(Dispatchers.Main) { status.text = getString(R.string.status_update, i) }
        delay(MEDIA_DELAY_MS)
      }
      withContext(Dispatchers.Main) {
        stopMedia()
        status.setText(R.string.status_done)
        btn.isEnabled = true
        progress.visibility = View.GONE
        currentAnimator?.cancel()
        illustration?.scaleX = 1.0f
        illustration?.scaleY = 1.0f
      }
    }
  }

  private fun updatePlaybackState(session: MediaSession, state: Int) {
    session.setPlaybackState(
      PlaybackState.Builder()
        .setState(state, mediaPlayer?.currentPosition?.toLong() ?: 0L, 1.0f)
        .setActions(
          PlaybackState.ACTION_PLAY or PlaybackState.ACTION_PAUSE or PlaybackState.ACTION_STOP
        )
        .build()
    )
  }

  private fun stopMedia() {
    mediaPlayer?.stop()
    mediaPlayer?.release()
    mediaPlayer = null
    mediaSession?.isActive = false
    mediaSession?.release()
    mediaSession = null
    val notificationManager =
      context?.getSystemService(Context.NOTIFICATION_SERVICE) as? NotificationManager
    notificationManager?.cancel(MEDIA_NOTIFICATION_ID)
  }

  private fun runMessagingScenario(status: TextView, btn: Button, progress: ProgressBar) {
    val illustration = view?.findViewById<ImageView>(R.id.scenarioIllustration)
    currentAnimator?.cancel()
    currentAnimator = startPulsingAnimation(illustration)

    btn.isEnabled = false
    status.visibility = View.VISIBLE
    status.text = getString(R.string.status_running_messaging)
    progress.visibility = View.VISIBLE

    viewLifecycleOwner.lifecycleScope.launch(Dispatchers.Default) {
      val avatarBitmap = BitmapFactory.decodeResource(resources, R.drawable.avatar)
      val highResAvatar = avatarBitmap.scale(BITMAP_SCALE_LARGE, BITMAP_SCALE_LARGE)
      val notificationManager =
        requireContext().getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager

      for (i in 1..SCENARIO_LOOP_COUNT) {
        val person =
          android.app.Person.Builder()
            .setName(getString(R.string.scenario_messaging_sender))
            .setIcon(Icon.createWithBitmap(highResAvatar))
            .build()

        val style =
          Notification.MessagingStyle(person)
            .addMessage(
              getString(R.string.scenario_messaging_text),
              System.currentTimeMillis(),
              person,
            )

        val notification =
          Notification.Builder(requireContext(), MainActivity.CHANNEL_ID)
            .setSmallIcon(android.R.drawable.ic_dialog_email)
            .setStyle(style)
            .setPriority(Notification.PRIORITY_HIGH)
            .setDefaults(Notification.DEFAULT_ALL)
            .build()

        notificationManager.notify(MESSAGING_NOTIFICATION_BASE_ID + i, notification)
        withContext(Dispatchers.Main) { status.text = getString(R.string.status_batch_update, i) }
        delay(SCENARIO_BATCH_DELAY_MS)
      }
      withContext(Dispatchers.Main) {
        status.setText(R.string.status_done)
        btn.isEnabled = true
        progress.visibility = View.GONE
        currentAnimator?.cancel()
        illustration?.scaleX = 1.0f
        illustration?.scaleY = 1.0f
      }
    }
  }

  private fun runBigPictureScenario(status: TextView, btn: Button, progress: ProgressBar) {
    val illustration = view?.findViewById<ImageView>(R.id.scenarioIllustration)
    currentAnimator?.cancel()
    currentAnimator = startPulsingAnimation(illustration)

    btn.isEnabled = false
    status.visibility = View.VISIBLE
    status.text = getString(R.string.status_running_big_pic)
    progress.visibility = View.VISIBLE

    val useBitmap = view?.findViewById<RadioButton>(R.id.radioBitmap)?.isChecked ?: true
    viewLifecycleOwner.lifecycleScope.launch(Dispatchers.Default) {
      val notificationManager =
        requireContext().getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager

      val landscapeBitmap = BitmapFactory.decodeResource(resources, R.drawable.landscape)
      val fineBitmap = landscapeBitmap.scale(BITMAP_SCALE_XLARGE, BITMAP_SCALE_XLARGE)
      for (i in 1..SCENARIO_LOOP_COUNT) {
        val style =
          if (useBitmap) {
            Notification.BigPictureStyle().bigPicture(fineBitmap)
          } else {
            val uri =
              getUriForResource(requireContext(), R.drawable.landscape, "landscape_full.jpg")
            // bigPicture(Icon) was added in API 31.
            Notification.BigPictureStyle().bigPicture(Icon.createWithContentUri(uri))
          }

        val notification =
          Notification.Builder(requireContext(), MainActivity.CHANNEL_ID)
            .setSmallIcon(android.R.drawable.ic_dialog_alert)
            .setContentTitle(getString(R.string.scenario_big_pic_verification, i))
            .setStyle(style)
            .setPriority(Notification.PRIORITY_HIGH)
            .setDefaults(Notification.DEFAULT_ALL)
            .build()

        notificationManager.notify(BIGPIC_NOTIFICATION_BASE_ID + i, notification)
        withContext(Dispatchers.Main) { status.text = getString(R.string.status_batch_update, i) }
        delay(SCENARIO_BATCH_DELAY_MS)
      }
      withContext(Dispatchers.Main) {
        status.setText(R.string.status_done)
        btn.isEnabled = true
        progress.visibility = View.GONE
        currentAnimator?.cancel()
        illustration?.scaleX = 1.0f
        illustration?.scaleY = 1.0f
      }
    }
  }

  private fun runPersonScenario(status: TextView, btn: Button, progress: ProgressBar) {
    val illustration = view?.findViewById<ImageView>(R.id.scenarioIllustration)
    currentAnimator?.cancel()
    currentAnimator = startPulsingAnimation(illustration)

    btn.isEnabled = false
    status.visibility = View.VISIBLE
    status.text = getString(R.string.status_running_person)
    progress.visibility = View.VISIBLE

    val useBitmap = view?.findViewById<RadioButton>(R.id.radioBitmap)?.isChecked ?: true
    viewLifecycleOwner.lifecycleScope.launch(Dispatchers.Default) {
      val notificationManager =
        requireContext().getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager

      val icon: Icon
      if (useBitmap) {
        val avatarBitmap = BitmapFactory.decodeResource(resources, R.drawable.avatar)
        val highResBitmap = avatarBitmap.scale(BITMAP_SCALE_LARGE, BITMAP_SCALE_LARGE)
        icon = Icon.createWithBitmap(highResBitmap)
      } else {
        val uri = getUriForResource(requireContext(), R.drawable.avatar, "avatar_icon.jpg")
        icon = Icon.createWithContentUri(uri)
      }

      for (i in 1..SCENARIO_LOOP_COUNT) {
        val person =
          android.app.Person.Builder()
            .setName(getString(R.string.scenario_person_sender))
            .setIcon(icon)
            .build()

        val style =
          Notification.MessagingStyle(person)
            .addMessage(
              getString(R.string.scenario_person_test_message, i),
              System.currentTimeMillis(),
              person,
            )

        val notification =
          Notification.Builder(requireContext(), MainActivity.CHANNEL_ID)
            .setSmallIcon(android.R.drawable.ic_dialog_email)
            .setStyle(style)
            .setPriority(Notification.PRIORITY_HIGH)
            .setDefaults(Notification.DEFAULT_ALL)
            .build()

        notificationManager.notify(PERSON_NOTIFICATION_BASE_ID + i, notification)
        withContext(Dispatchers.Main) { status.text = getString(R.string.status_batch_update, i) }
        delay(SCENARIO_BATCH_DELAY_MS)
      }
      withContext(Dispatchers.Main) {
        status.setText(R.string.status_done)
        btn.isEnabled = true
        progress.visibility = View.GONE
        currentAnimator?.cancel()
        illustration?.scaleX = 1.0f
        illustration?.scaleY = 1.0f
      }
    }
  }

  override fun onDestroyView() {
    super.onDestroyView()
    currentAnimator?.cancel()
    currentAnimator = null
    stopMedia()
  }
}
