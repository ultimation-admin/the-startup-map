import { AuthenticateWithRedirectCallback } from "@clerk/nextjs";

export default function SSOCallbackPage() {
  return (
    <div
      style={{
        minHeight: "100vh",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        background: "#ffffff",
      }}
    >
      <AuthenticateWithRedirectCallback
        continueSignUpUrl="/profile/setup"
        signUpForceRedirectUrl="/profile/setup"
        signInForceRedirectUrl="/"
      />
    </div>
  );
}
