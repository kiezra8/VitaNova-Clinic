package com.kiecare;

import android.Manifest;
import android.app.NotificationManager;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;

import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
import com.google.firebase.FirebaseApp;
import com.google.firebase.messaging.FirebaseMessaging;

/** Lets the app's screens set up call pushes and pick up a call answered from the notification. */
@CapacitorPlugin(
        name = "CallPush",
        permissions = @Permission(strings = {Manifest.permission.POST_NOTIFICATIONS}, alias = "notifications")
)
public class CallPushPlugin extends Plugin {
    private static CallPushPlugin instance;
    private static JSObject pendingAnswer;

    @Override
    public void load() {
        instance = this;
        CallNotifications.ensureChannels(getContext());
    }

    /** Called by MainActivity when the doctor tapped Answer */
    static void deliverAnswer(Intent intent) {
        JSObject call = new JSObject();
        call.put("sessionId", intent.getStringExtra(CallNotifications.EXTRA_SESSION));
        call.put("clinicianId", intent.getStringExtra(CallNotifications.EXTRA_CLINICIAN));
        call.put("callerName", intent.getStringExtra(CallNotifications.EXTRA_CALLER));
        call.put("callType", intent.getStringExtra(CallNotifications.EXTRA_TYPE));
        pendingAnswer = call;
        if (instance != null) instance.notifyListeners("answer", call, true);
    }

    static void onNewToken(String token) {
        if (instance != null) {
            JSObject o = new JSObject();
            o.put("token", token);
            instance.notifyListeners("token", o, true);
        }
    }

    @PluginMethod
    public void takePendingAnswer(PluginCall call) {
        JSObject res = new JSObject();
        res.put("call", pendingAnswer);
        pendingAnswer = null;
        call.resolve(res);
    }

    @PluginMethod
    public void requestPermission(PluginCall call) {
        if (Build.VERSION.SDK_INT >= 33 && getPermissionState("notifications") != PermissionState.GRANTED) {
            requestPermissionForAlias("notifications", call, "permissionDone");
        } else {
            permissionResult(call);
        }
    }

    @PermissionCallback
    private void permissionDone(PluginCall call) {
        permissionResult(call);
    }

    private void permissionResult(PluginCall call) {
        JSObject res = new JSObject();
        res.put("granted", Build.VERSION.SDK_INT < 33 || getPermissionState("notifications") == PermissionState.GRANTED);
        res.put("fullScreen", canFullScreen());
        call.resolve(res);
    }

    private boolean canFullScreen() {
        if (Build.VERSION.SDK_INT < 34) return true;
        NotificationManager nm = getContext().getSystemService(NotificationManager.class);
        return nm.canUseFullScreenIntent();
    }

    /** Android 14+: the switch that lets the call screen show over the lock screen */
    @PluginMethod
    public void openFullScreenSettings(PluginCall call) {
        if (Build.VERSION.SDK_INT >= 34) {
            Intent i = new Intent(Settings.ACTION_MANAGE_APP_USE_FULL_SCREEN_INTENT,
                    Uri.parse("package:" + getContext().getPackageName()));
            i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(i);
        }
        call.resolve();
    }

    @PluginMethod
    public void getToken(PluginCall call) {
        if (FirebaseApp.getApps(getContext()).isEmpty()) {
            // Push is not set up in this build (no google-services.json)
            JSObject res = new JSObject();
            res.put("token", null);
            call.resolve(res);
            return;
        }
        FirebaseMessaging.getInstance().getToken().addOnCompleteListener(task -> {
            JSObject res = new JSObject();
            res.put("token", task.isSuccessful() ? task.getResult() : null);
            call.resolve(res);
        });
    }

    /** Stop ringing on this phone (e.g. the call was answered inside the app) */
    @PluginMethod
    public void stopRinging(PluginCall call) {
        CallNotifications.stopRinging(getContext(), call.getString("sessionId"), false, null);
        call.resolve();
    }

    /** While a call answered from the lock screen is on, keep it on top of the lock screen */
    @PluginMethod
    public void setOverLockScreen(PluginCall call) {
        boolean on = Boolean.TRUE.equals(call.getBoolean("on", false));
        getActivity().runOnUiThread(() -> {
            if (on) IncomingCallActivity.showOverLockScreen(getActivity());
            else IncomingCallActivity.stopShowingOverLockScreen(getActivity());
        });
        call.resolve();
    }
}
