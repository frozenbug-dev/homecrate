package expo.modules.predictiveback

import androidx.activity.OnBackPressedCallback
import com.facebook.react.ReactActivity
import expo.modules.kotlin.functions.Queues
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/**
 * React Native's activity keeps a back callback enabled at all times, so it
 * can forward every back press to JS. While any callback is enabled, Android
 * skips the predictive back-to-home animation. This module switches that
 * callback off while JS has nothing to go back to, so the system handles
 * back (and animates it) itself.
 */
class PredictiveBackModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("PredictiveBack")

    /** Whether the app handles back itself. Returns false if the callback couldn't be found. */
    AsyncFunction("setHandlesBack") { handles: Boolean ->
      val activity = appContext.currentActivity as? ReactActivity ?: return@AsyncFunction false
      val callback = reactBackCallback(activity) ?: return@AsyncFunction false
      callback.isEnabled = handles
      true
    }.runOnQueue(Queues.MAIN)
  }

  /**
   * ReactActivity's callback is private. Find it by type rather than by
   * name, so it still resolves when R8 renames the field in release builds.
   */
  private fun reactBackCallback(activity: ReactActivity): OnBackPressedCallback? {
    val field = ReactActivity::class.java.declaredFields.firstOrNull {
      OnBackPressedCallback::class.java.isAssignableFrom(it.type)
    } ?: return null
    field.isAccessible = true
    return field.get(activity) as? OnBackPressedCallback
  }
}
