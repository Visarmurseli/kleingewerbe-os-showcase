import { registrationOpen } from "@/lib/registration";
import { SignInForm } from "./sign-in-form";

export const dynamic = "force-dynamic";

export default async function Anmelden() {
  return <SignInForm canRegister={await registrationOpen()} />;
}
