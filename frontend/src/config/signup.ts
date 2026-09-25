// Sign-up policy shared by the verification UI. Timers (code lifetime, resend
// cooldown) come from the server with each code.

/** Digits in an email verification code (the API accepts exactly this many). */
export const OTP_CODE_LENGTH = 6;
