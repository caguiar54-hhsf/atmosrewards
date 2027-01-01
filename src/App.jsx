import React, { useEffect, useState } from "react";
import { supabase } from "./lib/supabaseClient";
import { installStorageShim } from "./lib/storageShim";
import { forgetAll, hasSignIn, isOffline, lastUser, rememberUser } from "./lib/offline";
import { deriveUser, updateProfile, changePassword, uploadAvatar } from "./lib/profile";
import { deleteAccount } from "./lib/deleteAccount";
import Auth from "./Auth";
import AtmosTracker from "./AtmosTracker";

installStorageShim();

export default function App() {
  const [session, setSession] = useState(undefined); // undefined = loading, null = signed out
  const [authMode, setAuthMode] = useState("signin");

  useEffect(() => {
    // Signed in on this device, but the sign-in can't be renewed without internet: carry on as the
    // same person with what's saved here. Supabase renews it once there's a connection.
    const carryOn = () => (hasSignIn() && lastUser() ? { user: lastUser(), offline: true } : null);
    const use = (s) => {
      if (s) rememberUser(s.user);
      setSession(s || carryOn());
    };
    if (isOffline() && carryOn()) setSession(carryOn());
    const slow = setTimeout(() => setSession((prev) => (prev === undefined ? carryOn() || undefined : prev)), 3000);
    supabase.auth
      .getSession()
      .then(({ data }) => use(data.session))
      .catch(() => use(null));
    const { data: listener } = supabase.auth.onAuthStateChange((event, s) => {
      if (event === "SIGNED_OUT") {
        forgetAll();
        setSession(null);
        return;
      }
      if (event === "PASSWORD_RECOVERY") {
        setAuthMode("reset");
      }
      use(s);
    });
    return () => {
      clearTimeout(slow);
      listener.subscription.unsubscribe();
    };
  }, []);

  if (session === undefined) {
    return (
      <div className="auth-root">
        <span className="muted">Loading&hellip;</span>
      </div>
    );
  }

  // Show the reset-password screen if we're mid-recovery, even if a session already
  // exists (Supabase signs the recovery link into a session before the person sets a
  // new password).
  if (!session || authMode === "reset") {
    return <Auth mode={session && authMode === "reset" ? "reset" : "signin"} />;
  }

  const user = deriveUser(session);

  return (
    <AtmosTracker
      user={user}
      onSignOut={() => supabase.auth.signOut()}
      onDeleteAccount={deleteAccount}
      onUpdateProfile={(p) => updateProfile(p)}
      onChangePassword={(newPassword) => changePassword(newPassword)}
      onUploadAvatar={(file) => uploadAvatar(file)}
    />
  );
}
