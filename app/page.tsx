"use client";

import React, { useState, useEffect, useRef } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { 
  Chrome, 
  Mail, 
  Check, 
  RefreshCw, 
  ArrowRight, 
  LogOut, 
  User, 
  ShieldAlert,
  Inbox,
  Sparkles,
  Lock,
  Eye,
  EyeOff,
  UserPlus,
  LogIn,
  ArrowLeft,
  KeyRound
} from "lucide-react";
import { supabase } from "@/lib/supabase";

export default function AuthPage() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [user, setUser] = useState<any>(null);
  
  // Auth view options
  const [mode, setMode] = useState<"signin" | "signup">("signin");
  const [signinType, setSigninType] = useState<"password" | "otp">("password");
  
  // 6-digit OTP verification screen control
  const [showOtpVerifyScreen, setShowOtpVerifyScreen] = useState(false);
  const [otpValues, setOtpValues] = useState<string[]>(Array(6).fill(""));
  const inputRefs = useRef<(HTMLInputElement | null)[]>([]);

  // Feedback messaging
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  // Check current session on mount and subscribe to changes
  useEffect(() => {
    async function checkSession() {
      try {
        const { data: { session } } = await supabase.auth.getSession();
        if (session) {
          setUser(session.user);
        }
      } catch (err) {
        console.error("Error reading session:", err);
      }
    }
    checkSession();

    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      if (session) {
        setUser(session.user);
      } else {
        setUser(null);
      }
    });

    return () => {
      if (subscription) subscription.unsubscribe();
    };
  }, []);

  // Sync keyboard input behavior in the 6-digit OTP fields
  useEffect(() => {
    if (showOtpVerifyScreen && inputRefs.current[0]) {
      inputRefs.current[0].focus();
    }
  }, [showOtpVerifyScreen]);

  const handleOtpChange = (index: number, val: string) => {
    // Only accept numeric inputs
    const numericValue = val.replace(/[^0-9]/g, "");
    if (!numericValue) {
      const newOtp = [...otpValues];
      newOtp[index] = "";
      setOtpValues(newOtp);
      return;
    }

    const newOtp = [...otpValues];
    // Grab the last digit if pasted/entered
    newOtp[index] = numericValue.slice(-1);
    setOtpValues(newOtp);

    // Focus next cell automatically
    if (index < 5 && newOtp[index]) {
      inputRefs.current[index + 1]?.focus();
    }
  };

  const handleOtpKeyDown = (index: number, e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Backspace") {
      const newOtp = [...otpValues];
      if (!newOtp[index] && index > 0) {
        // If current cell is empty, go backward and clear previous cell
        newOtp[index - 1] = "";
        setOtpValues(newOtp);
        inputRefs.current[index - 1]?.focus();
      } else {
        newOtp[index] = "";
        setOtpValues(newOtp);
      }
    }
  };

  const handleOtpPaste = (e: React.ClipboardEvent<HTMLInputElement>) => {
    e.preventDefault();
    const pastedData = e.clipboardData.getData("text").trim().replace(/[^0-9]/g, "").slice(0, 6);
    if (pastedData) {
      const digits = pastedData.split("");
      const newOtp = [...otpValues];
      for (let i = 0; i < 6; i++) {
        newOtp[i] = digits[i] || "";
      }
      setOtpValues(newOtp);
      const focusIndex = Math.min(digits.length, 5);
      inputRefs.current[focusIndex]?.focus();
    }
  };

  // Form submission handler for Sign In & Sign Up
  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email) {
      setErrorMessage("Please enter an email address.");
      return;
    }

    setErrorMessage(null);
    setSuccessMessage(null);
    setLoading(true);

    try {
      if (mode === "signup") {
        // Create dynamic account with email and password
        if (password.length < 6) {
          setErrorMessage("Password must contain at least 6 characters.");
          setLoading(false);
          return;
        }

        const { data, error } = await supabase.auth.signUp({
          email,
          password,
        });

        if (error) {
          setErrorMessage(error.message);
        } else {
          if (data.session) {
            setUser(data.session.user);
            setSuccessMessage("Your account has been registered & authenticated successfully!");
          } else {
            setSuccessMessage("Account created! Please check your email for a confirmation code or login details.");
            // If confirmation is active, they can verify straight away using OTP page
            setOtpValues(Array(6).fill(""));
            setShowOtpVerifyScreen(true);
          }
        }
      } else {
        // Login Flows
        if (signinType === "password") {
          // Standard password login
          if (!password) {
            setErrorMessage("Please enter your password.");
            setLoading(false);
            return;
          }

          const { data, error } = await supabase.auth.signInWithPassword({
            email,
            password,
          });

          if (error) {
            setErrorMessage(error.message);
          } else if (data.session) {
            setUser(data.session.user);
            setSuccessMessage("Successfully signed in!");
          }
        } else {
          // 6-digit OTP request route
          const { error } = await supabase.auth.signInWithOtp({
            email,
            options: {
              emailRedirectTo: typeof window !== "undefined" ? window.location.origin : undefined,
              shouldCreateUser: false,
            }
          });

          if (error) {
            setErrorMessage(error.message);
          } else {
            setOtpValues(Array(6).fill(""));
            setShowOtpVerifyScreen(true);
            setSuccessMessage("Check your inbox! We sent a 6-digit security verification code.");
          }
        }
      }
    } catch (err: any) {
      setErrorMessage(err?.message || "An unexpected error occurred.");
    } finally {
      setLoading(false);
    }
  };

  // 6-digit OTP verification handler
  const handleVerifyOtpSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const token = otpValues.join("");
    if (token.length < 6) {
      setErrorMessage("Please enter all 6 digits of the verification code.");
      return;
    }

    setErrorMessage(null);
    setSuccessMessage(null);
    setLoading(true);

    try {
      // Direct integration with Supabase verifyOtp
      const { data, error } = await supabase.auth.verifyOtp({
        email,
        token,
        type: mode === "signup" ? "signup" : "email"
      });

      if (error) {
        setErrorMessage(error.message);
      } else {
        if (data.session) {
          setUser(data.session.user);
          setShowOtpVerifyScreen(false);
          setSuccessMessage("Verification successful! You are now logged in.");
        } else {
          setSuccessMessage("Success! Account validated.");
          setShowOtpVerifyScreen(false);
        }
      }
    } catch (err: any) {
      setErrorMessage(err?.message || "Registration validation failed.");
    } finally {
      setLoading(false);
    }
  };

  // Google OAuth Auth Action
  const handleGoogleSignIn = async () => {
    setErrorMessage(null);
    setSuccessMessage(null);
    try {
      const { error } = await supabase.auth.signInWithOAuth({
        provider: "google",
        options: {
          redirectTo: typeof window !== "undefined" ? window.location.origin : undefined,
        },
      });
      if (error) {
        setErrorMessage(`Google authentication error: ${error.message}`);
      }
    } catch (err: any) {
      setErrorMessage(err?.message || "Google OAuth is currently unavailable in this context.");
    }
  };

  // Sign Out helper
  const handleLogOut = async () => {
    await supabase.auth.signOut();
    setUser(null);
    setSuccessMessage(null);
    setErrorMessage(null);
    setEmail("");
    setPassword("");
    setShowOtpVerifyScreen(false);
  };

  return (
    <div 
      id="auth-root-container" 
      className="min-h-screen relative overflow-hidden flex flex-col items-center justify-center p-4 sm:p-6 md:p-8 bg-[#090a0f] text-slate-100 font-sans selection:bg-indigo-500/30 selection:text-indigo-200"
    >
      {/* Premium Ambient Lights */}
      <div className="absolute top-[-10%] left-[-10%] w-[50%] h-[50%] rounded-full bg-indigo-500/10 blur-[130px] pointer-events-none" />
      <div className="absolute bottom-[-10%] right-[-10%] w-[50%] h-[50%] rounded-full bg-violet-600/10 blur-[130px] pointer-events-none" />

      {/* Subtle tech grid mesh layout overlay */}
      <div className="absolute inset-0 bg-[linear-gradient(to_right,#1e293b_1px,transparent_1px),linear-gradient(to_bottom,#1e293b_1px,transparent_1px)] bg-[size:4rem_4rem] [mask-image:radial-gradient(ellipse_60%_50%_at_50%_50%,#000_70%,transparent_100%)] opacity-25 pointer-events-none" />

      <div className="w-full max-w-[440px] relative z-10 flex flex-col items-center">
        
        {/* Glow backdrop */}
        <div className="absolute inset-0 rounded-3xl bg-gradient-to-b from-indigo-500/5 via-transparent to-transparent blur-2xl pointer-events-none" />

        {/* Beautiful Glassmorphic Card Container */}
        <div 
          id="auth-card" 
          className="w-full relative border border-slate-800/80 bg-[#11131c]/60 rounded-3xl p-6 sm:p-8 backdrop-blur-xl shadow-[0_24px_60px_-15px_rgba(0,0,0,0.8)] overflow-hidden"
        >
          {/* Subtle glowing header border line */}
          <div className="absolute top-0 inset-x-0 h-[2px] bg-gradient-to-r from-indigo-500 via-purple-500 to-pink-500" />

          <AnimatePresence mode="wait">
            {user ? (
              /* Authenticated Dashboard State */
              <motion.div 
                key="authenticated"
                initial={{ opacity: 0, y: 15 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -15 }}
                id="authenticated-state-container" 
                className="py-4 space-y-6 text-center"
              >
                <div className="w-16 h-16 mx-auto rounded-full bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center">
                  <Check className="w-7 h-7 text-emerald-400" />
                </div>
                
                <div className="space-y-1.5">
                  <h2 className="text-xl font-semibold tracking-tight text-slate-100">Welcome Back!</h2>
                  <p className="text-xs text-slate-400">You have authenticated successfully.</p>
                </div>

                <div className="bg-[#0b0c12] p-4 rounded-2xl border border-slate-800/80 text-left font-sans space-y-3 shadow-inner">
                  <div className="text-[10px] text-slate-500 uppercase tracking-widest font-bold border-b border-white/[0.04] pb-1.5 font-mono">
                    Session Profile
                  </div>
                  <div className="text-xs text-slate-300 flex items-center gap-2">
                    <User className="w-4 h-4 text-slate-500 shrink-0" />
                    <span className="text-slate-500">Email:</span> 
                    <span className="font-medium text-slate-200 font-mono truncate">{user.email || "Active User"}</span>
                  </div>
                </div>

                <button
                  id="sign-out-btn"
                  onClick={handleLogOut}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-xs font-semibold bg-slate-900 text-slate-300 hover:text-slate-100 border border-slate-800 hover:bg-slate-800 hover:border-slate-700 transition-all cursor-pointer active:scale-[0.98]"
                >
                  <LogOut className="w-4 h-4" /> Sign Out
                </button>
              </motion.div>
            ) : showOtpVerifyScreen ? (
              /* 6-digit dynamic OTP verification panel */
              <motion.div
                key="otp-verification-screen"
                initial={{ opacity: 0, y: 15 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -15 }}
                className="space-y-6"
              >
                <div className="flex items-center gap-1.5 text-left">
                  <button
                    type="button"
                    onClick={() => {
                      setShowOtpVerifyScreen(false);
                      setErrorMessage(null);
                      setSuccessMessage(null);
                    }}
                    className="p-1 px-2 rounded-lg bg-slate-900/60 text-slate-400 hover:text-slate-100 hover:bg-slate-800/85 transition-all text-[11px] font-medium flex items-center gap-1 cursor-pointer border border-slate-800"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" /> Back
                  </button>
                </div>

                <div className="text-center space-y-2">
                  <div className="w-12 h-12 mx-auto rounded-full bg-indigo-500/10 border border-indigo-500/20 flex items-center justify-center">
                    <KeyRound className="w-5.5 h-5.5 text-indigo-400 animate-pulse" />
                  </div>
                  <div>
                    <h2 className="text-lg font-semibold text-slate-100">Verify Verification Code</h2>
                    <p className="text-xs text-slate-400 max-w-[280px] mx-auto mt-1 leading-relaxed">
                      We sent a unique 6-digit secure code to <span className="text-indigo-300 font-mono text-[11px] font-medium underline select-all">{email}</span>.
                    </p>
                  </div>
                </div>

                {/* Inline alerts inside OTP verify screen */}
                {errorMessage && (
                  <div className="p-3 bg-red-950/20 border border-red-500/10 text-red-350 rounded-xl text-xs leading-relaxed flex items-start gap-2.5 text-left">
                    <ShieldAlert className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
                    <span>{errorMessage}</span>
                  </div>
                )}

                {successMessage && (
                  <div className="p-3.5 bg-indigo-950/20 border border-indigo-500/20 text-indigo-250 rounded-2xl text-xs leading-relaxed flex items-start gap-2.5 text-left">
                    <Inbox className="w-4.5 h-4.5 text-indigo-405 shrink-0 mt-0.5" />
                    <span>{successMessage}</span>
                  </div>
                )}

                <form onSubmit={handleVerifyOtpSubmit} className="space-y-6">
                  {/* Hexagon style grid for standard 6 digits OTP */}
                  <div className="flex justify-between gap-1.5 sm:gap-2.5" onPaste={handleOtpPaste}>
                    {otpValues.map((digit, index) => (
                      <input
                        key={index}
                        ref={(el) => { inputRefs.current[index] = el; }}
                        type="text"
                        inputMode="numeric"
                        pattern="[0-9]*"
                        maxLength={1}
                        value={digit}
                        onChange={(e) => handleOtpChange(index, e.target.value)}
                        onKeyDown={(e) => handleOtpKeyDown(index, e)}
                        className="w-full h-11 sm:h-12 text-center text-base font-bold text-slate-100 bg-[#0b0c12]/80 border border-slate-800/80 rounded-xl focus:border-indigo-500/70 focus:ring-1 focus:ring-indigo-500/20 outline-none transition-all font-mono"
                      />
                    ))}
                  </div>

                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full flex items-center justify-center gap-2 py-3 rounded-xl text-xs font-semibold bg-indigo-600 hover:bg-indigo-505 text-white active:scale-[0.98] transition-all cursor-pointer font-sans disabled:opacity-50"
                  >
                    {loading ? (
                      <RefreshCw className="w-4 h-4 animate-spin" />
                    ) : (
                      <>Verify Code & Sign In <ArrowRight className="w-3.5 h-3.5" /></>
                    )}
                  </button>
                </form>
              </motion.div>
            ) : (
              /* Authentication Input View */
              <motion.div
                key="auth-inputs"
                initial={{ opacity: 0, scale: 0.98 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.98 }}
                className="space-y-6"
              >
                {/* Mode Select Header Tab */}
                <div className="flex p-1 bg-[#0b0c12] border border-slate-800/80 rounded-xl">
                  <button
                    type="button"
                    onClick={() => {
                      setMode("signin");
                      setErrorMessage(null);
                      setSuccessMessage(null);
                    }}
                    className={`flex-1 py-2 text-xs font-semibold rounded-lg transition-all cursor-pointer flex items-center justify-center gap-1.5 ${
                      mode === "signin"
                        ? "bg-slate-900 text-slate-100 shadow-sm border border-slate-800"
                        : "text-slate-400 hover:text-slate-100"
                    }`}
                  >
                    <LogIn className="w-3.5 h-3.5" /> Sign In / Log In
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMode("signup");
                      setErrorMessage(null);
                      setSuccessMessage(null);
                    }}
                    className={`flex-1 py-2 text-xs font-semibold rounded-lg transition-all cursor-pointer flex items-center justify-center gap-1.5 ${
                      mode === "signup"
                        ? "bg-slate-900 text-slate-100 shadow-sm border border-slate-800"
                        : "text-slate-400 hover:text-slate-100"
                    }`}
                  >
                    <UserPlus className="w-3.5 h-3.5" /> Register / Sign Up
                  </button>
                </div>

                {/* Branding Icon & Introduction */}
                <div className="flex flex-col items-center space-y-2 pb-1 text-center">
                  <div className="w-11 h-11 rounded-2xl bg-indigo-500/10 border border-indigo-500/20 flex items-center justify-center shadow-lg shadow-indigo-500/5">
                    <Sparkles className="w-5 h-5 text-indigo-400" />
                  </div>
                  <div className="space-y-1">
                    <h2 className="text-xl font-semibold tracking-tight text-slate-100">
                      {mode === "signin" ? "Login to your workspace" : "Create your account"}
                    </h2>
                    <p className="text-xs text-slate-400 leading-normal max-w-[280px] mx-auto">
                      {mode === "signin" 
                        ? "Enter your credentials or choose passwordless verification." 
                        : "Register dynamic platform credentials to launch."}
                    </p>
                  </div>
                </div>

                {/* Notifications Panel */}
                <AnimatePresence mode="popLayout">
                  {errorMessage && (
                    <motion.div 
                      initial={{ opacity: 0, y: -5 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, scale: 0.95 }}
                      className="p-3 bg-red-950/20 border border-red-500/10 text-red-350 rounded-xl text-xs leading-relaxed flex items-start gap-2.5 text-left"
                    >
                      <ShieldAlert className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
                      <span>{errorMessage}</span>
                    </motion.div>
                  )}

                  {successMessage && (
                    <motion.div 
                      initial={{ opacity: 0, y: -5 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, scale: 0.95 }}
                      className="p-3.5 bg-indigo-950/20 border border-indigo-500/20 text-indigo-250 rounded-2xl text-xs leading-relaxed flex items-start gap-2.5 text-left"
                    >
                      <Inbox className="w-4.5 h-4.5 text-indigo-405 shrink-0 mt-0.5 animate-pulse" />
                      <span>{successMessage}</span>
                    </motion.div>
                  )}
                </AnimatePresence>

                {/* Form fields */}
                <form onSubmit={handleAuthSubmit} className="space-y-4 text-left">
                  {/* Email Input Field */}
                  <div className="space-y-1.5">
                    <label className="text-[10px] font-semibold tracking-wider text-slate-400 uppercase font-mono pl-1" htmlFor="email-input">
                      Email Address
                    </label>
                    <div className="relative group">
                      <Mail className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-500 group-focus-within:text-indigo-400 transition-colors" />
                      <input
                        id="email-input"
                        type="email"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="name@domain.com"
                        required
                        className="w-full pl-10 pr-4 py-2.5 bg-[#0b0c12]/80 outline-none border border-slate-800/80 rounded-xl text-xs text-slate-200 focus:border-indigo-500/60 focus:ring-1 focus:ring-indigo-500/30 transition-all font-sans animate-none"
                      />
                    </div>
                  </div>

                  {/* Sign-In sub-method toggle (Password vs. OTP) */}
                  {mode === "signin" && (
                    <div className="flex items-center justify-between pb-1 pl-1">
                      <span className="text-[10px] font-semibold tracking-wider text-slate-400 uppercase font-mono">
                        Verification Method
                      </span>
                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={() => setSigninType("password")}
                          className={`text-[10px] font-bold px-2 py-0.5 rounded ${
                            signinType === "password"
                              ? "bg-indigo-500/20 text-indigo-300 border border-indigo-500/20"
                              : "text-slate-550 hover:text-slate-405"
                          }`}
                        >
                          Password
                        </button>
                        <button
                          type="button"
                          onClick={() => setSigninType("otp")}
                          className={`text-[10px] font-bold px-2 py-0.5 rounded ${
                            signinType === "otp"
                              ? "bg-indigo-500/20 text-indigo-300 border border-indigo-500/20"
                              : "text-slate-555 hover:text-slate-400"
                          }`}
                        >
                          6-Digit OTP Code
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Dynamic Password Field (Used for Registering or Password Sign-In) */}
                  {(mode === "signup" || (mode === "signin" && signinType === "password")) && (
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between pl-1">
                        <label className="text-[10px] font-semibold tracking-wider text-slate-400 uppercase font-mono" htmlFor="password-input">
                          Password
                        </label>
                      </div>
                      <div className="relative group">
                        <Lock className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-500 group-focus-within:text-indigo-400 transition-colors" />
                        <input
                          id="password-input"
                          type={showPassword ? "text" : "password"}
                          value={password}
                          onChange={(e) => setPassword(e.target.value)}
                          placeholder="••••••••"
                          required
                          className="w-full pl-10 pr-10 py-2.5 bg-[#0b0c12]/80 outline-none border border-slate-800/80 rounded-xl text-xs text-slate-200 focus:border-indigo-500/60 focus:ring-1 focus:ring-indigo-500/30 transition-all font-sans"
                        />
                        <button
                          type="button"
                          onClick={() => setShowPassword(!showPassword)}
                          className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-300 p-1"
                        >
                          {showPassword ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                        </button>
                      </div>
                    </div>
                  )}

                  <button
                    id="submit-auth-btn"
                    type="submit"
                    disabled={loading}
                    className="w-full flex items-center justify-center gap-2 py-3 rounded-xl text-xs font-semibold bg-indigo-600 hover:bg-indigo-505 text-white active:scale-[0.98] transition-all cursor-pointer font-sans disabled:opacity-50 disabled:cursor-not-allowed shadow-md shadow-indigo-600/15"
                  >
                    {loading ? (
                      <RefreshCw className="w-4 h-4 animate-spin" />
                    ) : (
                      <>
                        {mode === "signin"
                          ? signinType === "password"
                            ? "Sign In with Password"
                            : "Send 6-Digit Code"
                          : "Register & Create Account"}
                        <ArrowRight className="w-3.5 h-3.5" />
                      </>
                    )}
                  </button>
                </form>

                {/* Aesthetic Divider */}
                <div className="relative flex items-center justify-center py-2 select-none">
                  <div className="absolute inset-x-0 h-[1px] bg-slate-800/60" />
                  <span className="relative px-3.5 bg-[#141622] text-[10px] text-slate-500 font-semibold font-mono text-center uppercase tracking-wider">
                    Or Continue With
                  </span>
                </div>

                {/* Google Sign-In Button */}
                <button
                  id="google-oauth-btn"
                  onClick={handleGoogleSignIn}
                  className="w-full flex items-center justify-center gap-2.5 px-4 py-2.5 rounded-xl text-xs font-semibold bg-[#0b0c12]/80 text-slate-350 border border-slate-800/80 hover:bg-[#11131c] hover:text-slate-150 transition-all cursor-pointer hover:border-slate-700/60 active:scale-[0.98] font-sans"
                >
                  <Chrome className="w-4 h-4 text-slate-400 shrink-0" /> Google Account
                </button>
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {/* Dynamic bottom informative helper */}
        <p className="text-center text-[10px] text-slate-600 font-mono mt-6 tracking-wide select-none">
          {mode === "signin" 
            ? "Secure Password or 6-digit dynamic OTP verification" 
            : "Requires unique email confirmation setup"}
        </p>
      </div>
    </div>
  );
}
