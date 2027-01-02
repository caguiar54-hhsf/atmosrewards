import React, { useEffect, useState } from "react";
import { LEGAL_DATE, LegalLink } from "./Legal";
import { heldTrip, onHeldTrip } from "./shareTrip";
import { supabase } from "./lib/supabaseClient";

// mode: 'signin' | 'signup' | 'forgot' | 'reset'
export default function Auth({ mode: initialMode = "signin" }) {
  const [mode, setMode] = useState(initialMode);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [status, setStatus] = useState("idle"); // idle | busy | done | error
  const [message, setMessage] = useState("");

  const reset = () => {
    setStatus("idle");
    setMessage("");
  };

  const submit = async (e) => {
    e.preventDefault();
    setStatus("busy");
    setMessage("");

    if (mode === "signin") {
      const { error } = await supabase.auth.signInWithPassword({ email, password });
      if (error) {
        setStatus("error");
        setMessage(error.message);
      }
      // on success, the session listener in App.jsx takes over
      return;
    }

    if (mode === "signup") {
      if (password.length < 6) {
        setStatus("error");
        setMessage("Password needs to be at least 6 characters.");
        return;
      }
      if (password !== confirm) {
        setStatus("error");
        setMessage("Passwords don't match.");
        return;
      }
      const { data, error } = await supabase.auth.signUp({
        email,
        password,
        options: { emailRedirectTo: window.location.origin, data: { full_name: name.trim(), agreed_to: LEGAL_DATE } },
      });
      if (error) {
        setStatus("error");
        setMessage(error.message);
      } else if (!data?.session) {
        // With a session they're already in, and App.jsx takes over.
        setStatus("done");
        setMessage("Check your email to confirm your account, then sign in.");
      }
      return;
    }

    if (mode === "forgot") {
      const { error } = await supabase.auth.resetPasswordForEmail(email, {
        redirectTo: window.location.origin,
      });
      if (error) {
        setStatus("error");
        setMessage(error.message);
      } else {
        setStatus("done");
        setMessage("Check your email for a password reset link.");
      }
      return;
    }

    if (mode === "reset") {
      if (password.length < 6) {
        setStatus("error");
        setMessage("Password needs to be at least 6 characters.");
        return;
      }
      if (password !== confirm) {
        setStatus("error");
        setMessage("Passwords don't match.");
        return;
      }
      const { error } = await supabase.auth.updateUser({ password });
      if (error) {
        setStatus("error");
        setMessage(error.message);
      } else {
        setStatus("done");
        setMessage("Password updated — you're signed in.");
      }
      return;
    }
  };

  const [waiting, setWaiting] = useState(heldTrip); // a shared trip to add once they're in
  useEffect(() => onHeldTrip(() => setWaiting(heldTrip())), []);

  const switchMode = (next) => {
    setMode(next);
    reset();
  };

  const titles = {
    signin: "Sign in",
    signup: "Create an account",
    forgot: "Reset your password",
    reset: "Set a new password",
  };

  return (
    <div className="auth-root">
      <div className="auth-box">
        <img className="auth-icon" src="/icon.svg" alt="" />
        <div>
          <h1>Kōlea</h1>
          <p className="label">{titles[mode]}</p>
          {waiting && mode !== "reset" && <p className="auth-waiting">{waiting.name} will be ready to add once you&rsquo;re in.</p>}
        </div>

        {status === "done" ? (
          <p role="status">{message}</p>
        ) : (
          <form onSubmit={submit}>
            {mode === "signup" && (
              <label className="field">
                <span>Name</span>
                <input required autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} />
              </label>
            )}
            {mode !== "reset" && (
              <label className="field">
                <span>Email</span>
                <input
                  type="email"
                  required
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
              </label>
            )}
            {(mode === "signin" || mode === "signup" || mode === "reset") && (
              <label className="field">
                <span>{mode === "reset" ? "New password" : "Password"}</span>
                <input
                  type="password"
                  required
                  minLength={6}
                  autoComplete={mode === "signin" ? "current-password" : "new-password"}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
              </label>
            )}
            {(mode === "signup" || mode === "reset") && (
              <label className="field">
                <span>Confirm password</span>
                <input
                  type="password"
                  required
                  minLength={6}
                  autoComplete="new-password"
                  value={confirm}
                  onChange={(e) => setConfirm(e.target.value)}
                />
              </label>
            )}
            {status === "error" && (
              <p className="form-error" role="alert">
                {message}
              </p>
            )}
            {mode === "signup" && (
              <p className="legal-note">
                By creating an account, you agree to the <LegalLink page="terms">Terms of use</LegalLink> and <LegalLink page="privacy">Privacy policy</LegalLink>.
              </p>
            )}
            <button type="submit" disabled={status === "busy"} className="btn btn-primary">
              {status === "busy"
                ? "Please wait..."
                : { signin: "Sign in", signup: "Create account", forgot: "Send reset link", reset: "Update password" }[mode]}
            </button>
          </form>
        )}

        <div className="auth-links">
          {mode === "signin" && (
            <>
              <button className="link-btn" onClick={() => switchMode("forgot")}>
                Forgot password?
              </button>
              <button className="link-btn" onClick={() => switchMode("signup")}>
                Create an account
              </button>
            </>
          )}
          {(mode === "signup" || mode === "forgot") && (
            <button className="link-btn" onClick={() => switchMode("signin")}>
              Back to sign in
            </button>
          )}
        </div>
        {mode !== "signup" && (
          <p className="legal-note">
            <LegalLink page="terms">Terms of use</LegalLink> and <LegalLink page="privacy">Privacy policy</LegalLink>
          </p>
        )}
      </div>
    </div>
  );
}
