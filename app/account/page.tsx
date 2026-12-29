import { DeleteAccount } from "@/app/account/_components/DeleteAccount";
import { NameForm } from "@/app/account/_components/NameForm";
import { PasswordForm } from "@/app/account/_components/PasswordForm";
import { InstallApp } from "@/components/install/InstallApp";
import { PageHeader } from "@/components/layout/PageHeader";
import { requireSignedIn } from "@/lib/auth/guard";
import { getAccount } from "@/lib/services/accountService";
import styles from "./page.module.css";

/** A7. Spec: buildPlan.md section 8.4. */
export default async function AccountPage() {
  const { user } = await requireSignedIn();
  const { name, email, role } = await getAccount(user.id);

  return (
    <div className={styles.page}>
      <PageHeader title="Account" summary={email} />
      <NameForm name={name} isStudent={role === "STUDENT"} />
      <PasswordForm />
      <InstallApp />
      <DeleteAccount isStudent={role === "STUDENT"} />
    </div>
  );
}
