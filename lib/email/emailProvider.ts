/** Swapping how email is sent is a change of env vars, not of code. */
export interface EmailProvider {
  sendPasswordResetEmail(to: string, resetUrl: string): Promise<void>;
  sendVerificationEmail(to: string, verifyUrl: string): Promise<void>;
  sendOfficerInviteEmail(to: string, joinUrl: string): Promise<void>;
}
