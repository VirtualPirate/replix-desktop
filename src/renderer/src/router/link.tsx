// Stand-in for next/link: a plain hash anchor; the hash router picks up the change.
import type { AnchorHTMLAttributes } from "react";

type Props = Omit<AnchorHTMLAttributes<HTMLAnchorElement>, "href"> & { href: string };

export default function Link({ href, ...rest }: Props) {
  return <a {...rest} href={`#${href}`} />;
}
