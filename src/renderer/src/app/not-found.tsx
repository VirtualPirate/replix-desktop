import { Gone } from "@/components/app/gone";

// Replaces Next's default 404 everywhere.
export default function NotFound() {
  return <Gone title="This page doesn't exist" />;
}
