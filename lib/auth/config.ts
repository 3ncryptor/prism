import NextAuth, { CredentialsSignin } from "next-auth";
import Credentials from "next-auth/providers/credentials";
import { EmailNotVerifiedError } from "@/lib/auth/credentials";
import { refreshSessionToken } from "@/lib/auth/sessionCheck";
import { userRepository } from "@/lib/db/repositories/userRepository";
import { getClientIp } from "@/lib/http/getClientIp";
import { attemptSignIn } from "@/lib/services/signInService";
import { RateLimitExceededError } from "@/lib/services/rateLimit/errors";

/** Auth.js passes the `code` of these errors on to the sign-in page's action. */
class EmailNotVerifiedSignInError extends CredentialsSignin {
  code = "email-not-verified";
}

class TooManyAttemptsSignInError extends CredentialsSignin {
  code = "too-many-attempts";
}

const SESSION_MAX_AGE_SECONDS = 24 * 60 * 60;

export const { handlers, auth, signIn, signOut } = NextAuth({
  // Without this, Auth.js refuses every request when the app doesn't run on Vercel.
  // Safe because one deployment serves one site.
  trustHost: true,
  session: { strategy: "jwt", maxAge: SESSION_MAX_AGE_SECONDS },
  pages: { signIn: "/sign-in" },
  providers: [
    Credentials({
      credentials: {
        email: { label: "Email", type: "email" },
        password: { label: "Password", type: "password" },
      },
      authorize: async (credentials, request) => {
        try {
          return await attemptSignIn({
            email: credentials.email,
            password: credentials.password,
            address: getClientIp(request),
          });
        } catch (error) {
          if (error instanceof EmailNotVerifiedError) throw new EmailNotVerifiedSignInError();
          if (error instanceof RateLimitExceededError) throw new TooManyAttemptsSignInError();
          throw error;
        }
      },
    }),
  ],
  callbacks: {
    jwt({ token, user }) {
      if (user) return { ...token, role: user.role, sessionVersion: user.sessionVersion };
      return refreshSessionToken(token, userRepository);
    },
    session({ session, token }) {
      if (session.user) {
        session.user.id = token.sub as string;
        session.user.role = token.role;
      }
      return session;
    },
  },
});
