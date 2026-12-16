package com.avicagan.household;

import android.content.Context;
import android.os.Build;
import android.os.VibrationEffect;
import android.os.Vibrator;
import android.os.VibratorManager;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/*
  The vault door's haptics (src/labs/vault/haptics.ts).

  Three tiers, picked per phone:
   1. Android's built-in effects (Android 12 and newer, where the phone says it
      has them): a deep THUD for each pair of bolts, CLICKs for the reader.
   2. Vibration with a strength level (Android 8 and newer, where the motor
      can vary its strength): the same rhythm, shaped by amplitude.
   3. Plain on/off vibration: the rhythm alone.

  The rumble is a looping waveform that alternates strong and weak steps, so
  it reads as grinding rather than a flat buzz. A hit replaces it; the web side
  starts it again when the hit is over.
*/
@CapacitorPlugin(name = "VaultHaptics")
public class VaultHapticsPlugin extends Plugin {

    private Vibrator vibrator;

    @Override
    public void load() {
        Context ctx = getContext();
        if (Build.VERSION.SDK_INT >= 31) {
            VibratorManager vm = (VibratorManager) ctx.getSystemService(Context.VIBRATOR_MANAGER_SERVICE);
            vibrator = vm != null ? vm.getDefaultVibrator() : null;
        } else {
            vibrator = (Vibrator) ctx.getSystemService(Context.VIBRATOR_SERVICE);
        }
    }

    private boolean usable() {
        return vibrator != null && vibrator.hasVibrator();
    }

    private boolean amplitude() {
        return Build.VERSION.SDK_INT >= 26 && vibrator.hasAmplitudeControl();
    }

    private boolean primitives() {
        if (Build.VERSION.SDK_INT < 31) return false;
        return vibrator.areAllPrimitivesSupported(
            VibrationEffect.Composition.PRIMITIVE_THUD,
            VibrationEffect.Composition.PRIMITIVE_CLICK,
            VibrationEffect.Composition.PRIMITIVE_LOW_TICK
        );
    }

    @PluginMethod
    public void info(PluginCall call) {
        JSObject ret = new JSObject();
        boolean ok = usable();
        ret.put("hasVibrator", ok);
        ret.put("amplitude", ok && amplitude());
        ret.put("primitives", ok && primitives());
        call.resolve(ret);
    }

    @PluginMethod
    public void play(PluginCall call) {
        String kind = call.getString("kind", "touch");
        if (!usable()) {
            call.resolve();
            return;
        }
        try {
            if (primitives()) {
                playComposed(kind);
            } else {
                playWave(kind);
            }
            call.resolve();
        } catch (Exception e) {
            call.reject("Couldn't vibrate: " + e.getMessage());
        }
    }

    /* Android 12+: the phone's own tuned effects. Delays are in ms, before each one. */
    private void playComposed(String kind) {
        if (Build.VERSION.SDK_INT < 31) return;
        VibrationEffect.Composition c = VibrationEffect.startComposition();
        switch (kind) {
            case "confirm":
                c.addPrimitive(VibrationEffect.Composition.PRIMITIVE_CLICK, 0.8f);
                c.addPrimitive(VibrationEffect.Composition.PRIMITIVE_CLICK, 1.0f, 70);
                break;
            case "fail":
                c.addPrimitive(VibrationEffect.Composition.PRIMITIVE_LOW_TICK, 1.0f);
                c.addPrimitive(VibrationEffect.Composition.PRIMITIVE_LOW_TICK, 1.0f, 80);
                break;
            case "boltIn":
                c.addPrimitive(VibrationEffect.Composition.PRIMITIVE_THUD, 1.0f);
                c.addPrimitive(VibrationEffect.Composition.PRIMITIVE_LOW_TICK, 0.7f, 30);
                break;
            case "boltOut":
                c.addPrimitive(VibrationEffect.Composition.PRIMITIVE_CLICK, 0.6f);
                break;
            case "unlock":
                c.addPrimitive(VibrationEffect.Composition.PRIMITIVE_THUD, 1.0f);
                c.addPrimitive(VibrationEffect.Composition.PRIMITIVE_THUD, 1.0f, 120);
                c.addPrimitive(VibrationEffect.Composition.PRIMITIVE_LOW_TICK, 1.0f, 60);
                break;
            case "swing":
                c.addPrimitive(VibrationEffect.Composition.PRIMITIVE_LOW_TICK, 1.0f);
                break;
            case "doorStop":
                c.addPrimitive(VibrationEffect.Composition.PRIMITIVE_THUD, 1.0f);
                break;
            case "wound":
                c.addPrimitive(VibrationEffect.Composition.PRIMITIVE_THUD, 0.6f);
                break;
            case "touch":
            default:
                c.addPrimitive(VibrationEffect.Composition.PRIMITIVE_CLICK, 0.9f);
                c.addPrimitive(VibrationEffect.Composition.PRIMITIVE_LOW_TICK, 0.8f, 20);
                break;
        }
        vibrator.vibrate(c.compose());
    }

    /* Older phones: the same rhythm as timings (ms) and strengths (0-255, 0 is a pause). */
    private void playWave(String kind) {
        long[] t;
        int[] a;
        switch (kind) {
            case "confirm":
                t = new long[] {0, 14, 40, 26};
                a = new int[] {0, 200, 0, 255};
                break;
            case "fail":
                t = new long[] {0, 35, 45, 35};
                a = new int[] {0, 170, 0, 170};
                break;
            case "boltIn":
                t = new long[] {0, 22, 10, 150};
                a = new int[] {0, 255, 0, 220};
                break;
            case "boltOut":
                t = new long[] {0, 40};
                a = new int[] {0, 150};
                break;
            case "unlock":
                t = new long[] {0, 24, 12, 170, 70, 280};
                a = new int[] {0, 255, 0, 230, 0, 255};
                break;
            case "swing":
                t = new long[] {0, 80};
                a = new int[] {0, 140};
                break;
            case "doorStop":
                t = new long[] {0, 14, 10, 170};
                a = new int[] {0, 255, 0, 230};
                break;
            case "wound":
                t = new long[] {0, 70};
                a = new int[] {0, 180};
                break;
            case "touch":
            default:
                t = new long[] {0, 55};
                a = new int[] {0, 210};
                break;
        }
        vibrateWave(t, a, -1);
    }

    private void vibrateWave(long[] timings, int[] strengths, int repeat) {
        if (Build.VERSION.SDK_INT >= 26) {
            if (amplitude()) {
                vibrator.vibrate(VibrationEffect.createWaveform(timings, strengths, repeat));
            } else {
                vibrator.vibrate(VibrationEffect.createWaveform(onOff(timings, strengths), repeat));
            }
        } else {
            legacyVibrate(onOff(timings, strengths), repeat);
        }
    }

    /* On/off timings with no strengths: keep the pulses, merge what can't be told apart. */
    private static long[] onOff(long[] timings, int[] strengths) {
        long[] out = new long[timings.length];
        for (int i = 0; i < timings.length; i++) {
            boolean on = strengths[i] > 0;
            boolean shouldBeOn = (i % 2) == 1;
            out[i] = on == shouldBeOn ? timings[i] : 0;
        }
        return out;
    }

    @SuppressWarnings("deprecation")
    private void legacyVibrate(long[] pattern, int repeat) {
        vibrator.vibrate(pattern, repeat);
    }

    /* The wheel's grind, looping until changed or stopped. level: 0 to 1. */
    @PluginMethod
    public void rumble(PluginCall call) {
        Double raw = call.getDouble("level", 0.0);
        double level = raw == null ? 0.0 : Math.max(0.0, Math.min(1.0, raw));
        if (!usable()) {
            call.resolve();
            return;
        }
        try {
            if (level <= 0.0) {
                vibrator.cancel();
            } else if (Build.VERSION.SDK_INT >= 26 && amplitude()) {
                int top = (int) Math.round(70 + level * 150);
                int[] shape = {100, 45, 85, 30, 95, 55, 75, 35};
                long[] t = new long[shape.length];
                int[] a = new int[shape.length];
                for (int i = 0; i < shape.length; i++) {
                    t[i] = 28;
                    a[i] = Math.max(1, Math.min(255, top * shape[i] / 100));
                }
                vibrator.vibrate(VibrationEffect.createWaveform(t, a, 0));
            } else {
                long on = Math.round(9 + level * 10);
                long off = Math.round(32 - level * 20);
                vibrateWave(new long[] {0, on, off, on, off, on, off, on}, new int[] {0, 255, 0, 255, 0, 255, 0, 255}, 0);
            }
            call.resolve();
        } catch (Exception e) {
            call.reject("Couldn't vibrate: " + e.getMessage());
        }
    }

    @PluginMethod
    public void stop(PluginCall call) {
        if (vibrator != null) vibrator.cancel();
        call.resolve();
    }

    @Override
    protected void handleOnPause() {
        if (vibrator != null) vibrator.cancel();
        super.handleOnPause();
    }
}
