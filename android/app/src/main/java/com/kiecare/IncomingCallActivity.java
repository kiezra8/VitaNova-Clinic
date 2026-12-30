package com.kiecare;

import android.app.Activity;
import android.content.Intent;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.View;
import android.view.WindowManager;
import android.widget.LinearLayout;
import android.widget.TextView;

import java.lang.ref.WeakReference;
import java.util.HashMap;
import java.util.Map;

/** Full-screen incoming call, shown even when the phone is locked (like WhatsApp). */
public class IncomingCallActivity extends Activity {
    private static WeakReference<IncomingCallActivity> current = new WeakReference<>(null);
    private final Handler handler = new Handler(Looper.getMainLooper());

    static void closeIfOpen() {
        IncomingCallActivity a = current.get();
        if (a != null) a.runOnUiThread(a::finish);
    }

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        current = new WeakReference<>(this);
        showOverLockScreen(this);

        Intent in = getIntent();
        String session = in.getStringExtra(CallNotifications.EXTRA_SESSION);
        // The call already ended or was answered elsewhere
        if (session == null || !session.equals(CallNotifications.ringingSession(this))) {
            finish();
            return;
        }
        String caller = in.getStringExtra(CallNotifications.EXTRA_CALLER);
        if (caller == null || caller.isEmpty()) caller = "WonaHealth patient";
        boolean video = !"audio".equals(in.getStringExtra(CallNotifications.EXTRA_TYPE));

        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setGravity(Gravity.CENTER_HORIZONTAL);
        root.setBackgroundColor(Color.parseColor("#0F172A"));
        root.setPadding(dp(24), dp(72), dp(24), dp(64));

        TextView app = text("WonaHealth", 14, "#94A3B8", false);
        root.addView(app);

        TextView kind = text(video ? "Incoming video call" : "Incoming voice call", 16, "#CBD5E1", false);
        kind.setPadding(0, dp(8), 0, 0);
        root.addView(kind);

        // Caller initials in a circle
        TextView initials = text(initials(caller), 44, "#FFFFFF", true);
        initials.setGravity(Gravity.CENTER);
        GradientDrawable circle = new GradientDrawable();
        circle.setShape(GradientDrawable.OVAL);
        circle.setColor(Color.parseColor("#0EA5E9"));
        initials.setBackground(circle);
        LinearLayout.LayoutParams ip = new LinearLayout.LayoutParams(dp(132), dp(132));
        ip.topMargin = dp(48);
        root.addView(initials, ip);

        TextView name = text(caller, 26, "#FFFFFF", true);
        name.setGravity(Gravity.CENTER);
        name.setPadding(0, dp(24), 0, 0);
        root.addView(name);

        View spacer = new View(this);
        root.addView(spacer, new LinearLayout.LayoutParams(1, 0, 1f));

        LinearLayout buttons = new LinearLayout(this);
        buttons.setOrientation(LinearLayout.HORIZONTAL);
        buttons.setGravity(Gravity.CENTER);
        buttons.addView(roundButton("Decline", "#E11D48", v -> {
            CallActionReceiver.decline(this, getIntent());
            finish();
        }));
        View gap = new View(this);
        buttons.addView(gap, new LinearLayout.LayoutParams(dp(96), 1));
        buttons.addView(roundButton("Answer", "#10B981", v -> answer()));
        root.addView(buttons);

        setContentView(root);

        // Close by itself when the ringing time is over
        handler.postDelayed(this::finish, CallNotifications.RING_MS);
    }

    private void answer() {
        Map<String, String> call = new HashMap<>();
        Intent in = getIntent();
        call.put("sessionId", in.getStringExtra(CallNotifications.EXTRA_SESSION));
        call.put("clinicianId", in.getStringExtra(CallNotifications.EXTRA_CLINICIAN));
        call.put("callerName", in.getStringExtra(CallNotifications.EXTRA_CALLER));
        call.put("callType", in.getStringExtra(CallNotifications.EXTRA_TYPE));
        startActivity(CallNotifications.answerIntent(this, call));
        finish();
    }

    /** Lets a screen appear on top of the lock screen and wake the phone */
    static void showOverLockScreen(Activity a) {
        if (Build.VERSION.SDK_INT >= 27) {
            a.setShowWhenLocked(true);
            a.setTurnScreenOn(true);
        } else {
            a.getWindow().addFlags(WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED
                    | WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON);
        }
        a.getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
    }

    static void stopShowingOverLockScreen(Activity a) {
        if (Build.VERSION.SDK_INT >= 27) {
            a.setShowWhenLocked(false);
            a.setTurnScreenOn(false);
        } else {
            a.getWindow().clearFlags(WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED
                    | WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON);
        }
        a.getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
    }

    @Override
    protected void onDestroy() {
        handler.removeCallbacksAndMessages(null);
        if (current.get() == this) current = new WeakReference<>(null);
        super.onDestroy();
    }

    private TextView text(String s, int sp, String color, boolean bold) {
        TextView t = new TextView(this);
        t.setText(s);
        t.setTextSize(TypedValue.COMPLEX_UNIT_SP, sp);
        t.setTextColor(Color.parseColor(color));
        if (bold) t.setTypeface(Typeface.DEFAULT_BOLD);
        t.setGravity(Gravity.CENTER_HORIZONTAL);
        return t;
    }

    private View roundButton(String label, String color, View.OnClickListener onClick) {
        LinearLayout col = new LinearLayout(this);
        col.setOrientation(LinearLayout.VERTICAL);
        col.setGravity(Gravity.CENTER_HORIZONTAL);
        TextView b = text(label.equals("Answer") ? "\u260E" : "\u2715", 30, "#FFFFFF", true);
        b.setGravity(Gravity.CENTER);
        GradientDrawable bg = new GradientDrawable();
        bg.setShape(GradientDrawable.OVAL);
        bg.setColor(Color.parseColor(color));
        b.setBackground(bg);
        b.setOnClickListener(onClick);
        b.setContentDescription(label);
        col.addView(b, new LinearLayout.LayoutParams(dp(76), dp(76)));
        TextView l = text(label, 15, "#E2E8F0", false);
        l.setPadding(0, dp(10), 0, 0);
        col.addView(l);
        return col;
    }

    private static String initials(String name) {
        String n = name.replaceFirst("(?i)^dr\\.?\\s+", "").trim();
        StringBuilder sb = new StringBuilder();
        for (String w : n.split("\\s+")) {
            if (!w.isEmpty() && sb.length() < 2) sb.append(Character.toUpperCase(w.charAt(0)));
        }
        return sb.length() == 0 ? "P" : sb.toString();
    }

    private int dp(int v) {
        return Math.round(v * getResources().getDisplayMetrics().density);
    }
}
