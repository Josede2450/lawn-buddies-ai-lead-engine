import Image from "next/image";

export function BrandLeaf({ className }: { className: string }) {
  return <Image src="/lawn-buddies/bright-green-leaf.png" alt="" width={64} height={64} className={className} />;
}
