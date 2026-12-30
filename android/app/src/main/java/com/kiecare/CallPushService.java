package com.kiecare;

import androidx.annotation.NonNull;

import com.google.firebase.messaging.FirebaseMessagingService;
import com.google.firebase.messaging.RemoteMessage;

import java.util.Map;

/** Receives call pushes from wonahealth.com, even when the app is closed. */
public class CallPushService extends FirebaseMessagingService {

    @Override
    public void onMessageReceived(@NonNull RemoteMessage message) {
        Map<String, String> data = message.getData();
        String type = data.get("type");
        if ("call".equals(type)) {
            if (!MainActivity.visible) CallNotifications.showIncoming(this, data); // open app rings by itself
        } else if ("cancel".equals(type)) {
            // HANGUP = the patient gave up before anyone answered; ANSWERED / DECLINE = handled on another phone
            boolean missed = "HANGUP".equals(data.get("reason"));
            CallNotifications.stopRinging(this, data.get("sessionId"), missed, data.get("callerName"));
        }
    }

    @Override
    public void onNewToken(@NonNull String token) {
        // The app sends the new address to WonaHealth the next time it opens
        CallPushPlugin.onNewToken(token);
    }
}
