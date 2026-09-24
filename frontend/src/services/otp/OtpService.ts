export interface OtpDispatch {
  /** Epoch ms after which the code is rejected. */
  expiresAt: number;
}

/** Emails one-time codes that prove a student owns their college address. */
export interface OtpService {
  /**
   * Only demo providers set this: the code to reveal in the UI because no real
   * email is sent. Real providers leave it undefined.
   */
  readonly demoCode?: string;
  sendCode(email: string): Promise<OtpDispatch>;
  resendCode(email: string): Promise<OtpDispatch>;
  verifyCode(email: string, code: string): Promise<boolean>;
}
