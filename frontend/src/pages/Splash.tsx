import { motion } from "framer-motion";
import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { ROUTES } from "@/app/routes";
import { LogoMark } from "@/components/brand/Logo";
import { useApp } from "@/state/useApp";

const FADE_OUT_AT_MS = 1500;
const LEAVE_AT_MS = 1950;

/** Brand splash that routes onward based on where the student left off. */
export default function Splash() {
  const navigate = useNavigate();
  const { onboardingComplete, plan } = useApp();
  const [leaving, setLeaving] = useState(false);

  useEffect(() => {
    const fadeTimer = window.setTimeout(() => setLeaving(true), FADE_OUT_AT_MS);
    const leaveTimer = window.setTimeout(
      () =>
        navigate(
          onboardingComplete
            ? plan
              ? ROUTES.discover
              : ROUTES.onboarding
            : ROUTES.welcome,
          // Replace, not push: Back from where it leads must not land here,
          // or the splash forwards straight back again and Back goes nowhere.
          { replace: true },
        ),
      LEAVE_AT_MS,
    );
    return () => {
      window.clearTimeout(fadeTimer);
      window.clearTimeout(leaveTimer);
    };
  }, [navigate, onboardingComplete, plan]);

  return (
    <motion.div
      exit={{ opacity: 0 }}
      className="fixed inset-0 flex flex-col items-center justify-center gradient-ink text-white"
    >
      <motion.span
        className="absolute h-80 w-80 rounded-full bg-primary/30 blur-3xl"
        animate={{ scale: [1, 1.2, 1], opacity: [0.3, 0.5, 0.3] }}
        transition={{ duration: 3, repeat: Infinity }}
      />
      <motion.div
        initial={{ scale: 0.7, opacity: 0, y: 10 }}
        animate={{ scale: 1, opacity: 1, y: 0 }}
        transition={{ type: "spring", stiffness: 200, damping: 16 }}
        className="relative"
      >
        <LogoMark className="h-20 w-20" />
      </motion.div>
      <motion.h1
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.35, duration: 0.5 }}
        className="relative mt-6 font-display text-3xl tracking-tight"
      >
        Campus Crush
      </motion.h1>
      <motion.p
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ delay: 0.6 }}
        className="relative mt-2 text-sm text-white/55"
      >
        Meet someone worth knowing
      </motion.p>
      <motion.span
        initial={{ opacity: 0 }}
        animate={{ opacity: leaving ? 0 : 1 }}
        transition={{ delay: 1 }}
        className="absolute bottom-12 h-1 w-10 overflow-hidden rounded-full bg-white/15"
      >
        <motion.span
          className="block h-full w-1/2 rounded-full bg-white/70"
          animate={{ x: ["-100%", "300%"] }}
          transition={{ duration: 1, repeat: Infinity, ease: "easeInOut" }}
        />
      </motion.span>
    </motion.div>
  );
}
