import LoginClient from '@/components/LoginClient';
import DemoEntry from '@/components/DemoEntry';
import { getOwnerName } from '@/lib/owner';
import { demoGuestLogin } from '@/lib/demo';

export const dynamic = 'force-dynamic';

export default async function LoginPage() {
  // الديمو بيدخل لوحده: مفيش كلمة سر ومفيش إعداد من صاحب الديمو.
  if (demoGuestLogin()) return <DemoEntry />;
  const owner = await getOwnerName();
  return <LoginClient owner={owner} />;
}
