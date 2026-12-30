package com.kiecare;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.media.AudioAttributes;
import android.media.RingtoneManager;
import android.net.Uri;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;

import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;
import androidx.core.app.Person;

import java.util.Map;

/**
 * Incoming call notification, like WhatsApp: rings until answered, shows a full-screen call
 * screen over the lock screen, and has Answer / Decline buttons.
 */
public final class CallNotifications {
    static final String CALLS_CHANNEL = "wona_calls_v1";
    static final String MISSED_CHANNEL = "wona_missed_v1";
    static final int CALL_ID = 4101;
    static final int MISSED_ID = 4102;
    static final long RING_MS = 60_000; // the caller gives up after 60 s

    static final String EXTRA_ANSWER = "wh_answer";
    static final String EXTRA_SESSION = "wh_session";
    static final String EXTRA_CLINICIAN = "wh_clinician";
    static final String EXTRA_CALLER = "wh_caller";
    static final String EXTRA_TYPE = "wh_type";

    private static final String PREFS = "wona_calls";
    private static final String KEY_RINGING = "ringing_session";

    private CallNotifications() {}

    static void ensureChannels(Context ctx) {
        if (Build.VERSION.SDK_INT < 26) return;
        NotificationManager nm = ctx.getSystemService(NotificationManager.class);
        if (nm.getNotificationChannel(CALLS_CHANNEL) == null) {
            NotificationChannel ch = new NotificationChannel(CALLS_CHANNEL, "Incoming calls", NotificationManager.IMPORTANCE_HIGH);
            ch.setDescription("Rings when a patient calls you");
            Uri ring = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_RINGTONE);
            ch.setSound(ring, new AudioAttributes.Builder()
                    .setUsage(AudioAttributes.USAGE_NOTIFICATION_RINGTONE)
                    .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                    .build());
            ch.enableVibration(true);
            ch.setVibrationPattern(new long[]{0, 1000, 1000});
            ch.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);
            ch.setBypassDnd(true);
            nm.createNotificationChannel(ch);
        }
        if (nm.getNotificationChannel(MISSED_CHANNEL) == null) {
            NotificationChannel ch = new NotificationChannel(MISSED_CHANNEL, "Missed calls", NotificationManager.IMPORTANCE_DEFAULT);
            nm.createNotificationChannel(ch);
        }
    }

    /** Intent that opens the app and answers the call */
    static Intent answerIntent(Context ctx, Map<String, String> call) {
        Intent i = new Intent(ctx, MainActivity.class);
        i.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        i.putExtra(EXTRA_ANSWER, true);
        putCall(i, call);
        return i;
    }

    static void putCall(Intent i, Map<String, String> call) {
        i.putExtra(EXTRA_SESSION, call.get("sessionId"));
        i.putExtra(EXTRA_CLINICIAN, call.get("clinicianId"));
        i.putExtra(EXTRA_CALLER, call.get("callerName"));
        i.putExtra(EXTRA_TYPE, call.get("callType"));
    }

    static void showIncoming(Context ctx, Map<String, String> call) {
        ensureChannels(ctx);
        String session = call.get("sessionId");
        String caller = call.get("callerName") == null || call.get("callerName").isEmpty() ? "WonaHealth patient" : call.get("callerName");
        boolean video = !"audio".equals(call.get("callType"));
        String what = video ? "Incoming video call" : "Incoming voice call";

        ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putString(KEY_RINGING, session).apply();

        int flags = PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE;

        Intent screen = new Intent(ctx, IncomingCallActivity.class);
        screen.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_NO_USER_ACTION);
        putCall(screen, call);
        PendingIntent fullScreen = PendingIntent.getActivity(ctx, 1, screen, flags);
        PendingIntent answer = PendingIntent.getActivity(ctx, 2, answerIntent(ctx, call), flags);

        Intent decline = new Intent(ctx, CallActionReceiver.class);
        decline.setAction(CallActionReceiver.ACTION_DECLINE);
        putCall(decline, call);
        PendingIntent declinePi = PendingIntent.getBroadcast(ctx, 3, decline, flags);

        Person person = new Person.Builder().setName(caller).setImportant(true).build();

        NotificationCompat.Builder b = new NotificationCompat.Builder(ctx, CALLS_CHANNEL)
                .setSmallIcon(R.mipmap.ic_launcher_foreground)
                .setContentTitle(caller)
                .setContentText(what)
                .setCategory(NotificationCompat.CATEGORY_CALL)
                .setPriority(NotificationCompat.PRIORITY_MAX)
                .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
                .setOngoing(true)
                .setAutoCancel(false)
                .setTimeoutAfter(RING_MS)
                .setSound(RingtoneManager.getDefaultUri(RingtoneManager.TYPE_RINGTONE))
                .setVibrate(new long[]{0, 1000, 1000})
                .setContentIntent(fullScreen)
                .setFullScreenIntent(fullScreen, true)
                .setStyle(NotificationCompat.CallStyle.forIncomingCall(person, declinePi, answer).setIsVideo(video));

        Notification n = b.build();
        n.flags |= Notification.FLAG_INSISTENT; // keep ringing until answered, declined or the caller hangs up
        try {
            NotificationManagerCompat.from(ctx).notify(CALL_ID, n);
        } catch (SecurityException e) {
            // notifications are switched off for the app
        }

        // Stop ringing after a minute even if nothing else tells us
        new Handler(Looper.getMainLooper()).postDelayed(() -> {
            if (session != null && session.equals(ringingSession(ctx))) stopRinging(ctx, session, true, caller);
        }, RING_MS);
    }

    static String ringingSession(Context ctx) {
        return ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString(KEY_RINGING, null);
    }

    /** Stop the ringing. When the caller gave up before anyone answered, leave a "Missed call" note. */
    static void stopRinging(Context ctx, String session, boolean missed, String caller) {
        String ringing = ringingSession(ctx);
        if (session != null && ringing != null && !session.equals(ringing)) return; // a different call
        ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().remove(KEY_RINGING).apply();
        NotificationManagerCompat.from(ctx).cancel(CALL_ID);
        IncomingCallActivity.closeIfOpen();
        if (missed && ringing != null) showMissed(ctx, caller);
    }

    private static void showMissed(Context ctx, String caller) {
        ensureChannels(ctx);
        Intent open = new Intent(ctx, MainActivity.class);
        open.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        PendingIntent pi = PendingIntent.getActivity(ctx, 4, open, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        Notification n = new NotificationCompat.Builder(ctx, MISSED_CHANNEL)
                .setSmallIcon(R.mipmap.ic_launcher_foreground)
                .setContentTitle("Missed call")
                .setContentText(caller == null || caller.isEmpty() ? "A patient called you" : caller + " called you")
                .setCategory(NotificationCompat.CATEGORY_MISSED_CALL)
                .setAutoCancel(true)
                .setContentIntent(pi)
                .build();
        try {
            NotificationManagerCompat.from(ctx).notify(MISSED_ID, n);
        } catch (SecurityException e) {
            // notifications are switched off for the app
        }
    }
}
