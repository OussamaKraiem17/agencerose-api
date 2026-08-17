const UNSAFE_TRUST_PROXY_VALUES = new Set(["true", "1", "*", "all"]);

export function getTrustedProxyCidrs(value?: string): string[] | false {
  const cidrs = (value ?? "")
    .split(",")
    .map((cidr) => cidr.trim())
    .filter(Boolean);

  if (cidrs.some((cidr) => UNSAFE_TRUST_PROXY_VALUES.has(cidr.toLowerCase()))) {
    throw new Error(
      "TRUSTED_PROXY_CIDRS must contain explicit proxy IP addresses or CIDRs",
    );
  }

  return cidrs.length > 0 ? cidrs : false;
}
