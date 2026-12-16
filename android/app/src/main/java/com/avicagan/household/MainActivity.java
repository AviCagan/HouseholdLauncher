package com.avicagan.household;

import android.os.Bundle;

import com.getcapacitor.BridgeActivity;

/*
  Plugins of our own are registered here, BEFORE super.onCreate: the bridge
  builds its plugin registry during that call, so anything added afterwards is
  missing from the WebView and every call into it rejects as "not implemented".

  VaultHapticsPlugin: the vault door's rumble and thuds (src/labs/vault).
*/
public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(VaultHapticsPlugin.class);
        super.onCreate(savedInstanceState);
    }
}
