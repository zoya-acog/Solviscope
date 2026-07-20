import ldap from "ldapjs";

type LdapAuthUser = {
  id: string;
  email: string;
  name: string;
  authType: "ldap";
};

function buildBindDn(username: string) {
  const trimmed = username.trim();
  const baseDn = process.env.LDAP_USER_DN;

  if (!baseDn) {
    throw new Error("LDAP_USER_DN is not configured.");
  }

  return `uid=${trimmed},${baseDn}`;
}

export async function authenticateWithLdap(
  username: string,
  password: string
): Promise<LdapAuthUser> {
  if (!username?.trim() || !password) {
    throw new Error("Username and password are required.");
  }

  const ldapUrl = process.env.LDAP_URI;
  if (!ldapUrl) {
    throw new Error("LDAP_URI is not configured.");
  }

  const normalizedUsername = username.trim().toLowerCase();
  const userDn = buildBindDn(normalizedUsername);
  const client = ldap.createClient({
    url: ldapUrl,
    timeout: 30000,
    connectTimeout: 30000,
  });

  return new Promise<LdapAuthUser>((resolve, reject) => {
    const timeoutId = setTimeout(() => {
      client.destroy();
      reject(new Error("LDAP authentication timed out."));
    }, 45000);

    client.bind(userDn, password, (err) => {
      clearTimeout(timeoutId);

      if (err) {
        client.destroy();
        reject(new Error("Invalid LDAP credentials."));
        return;
      }

      client.unbind(() => client.destroy());

      const email = normalizedUsername.includes("@")
        ? normalizedUsername
        : `${normalizedUsername}@${
            (process.env.ALLOWED_EMAIL_DOMAINS ?? "").split(",")[0] || "local"
          }`;

      resolve({
        id: `ldap:${normalizedUsername}`,
        email,
        name: normalizedUsername.split("@")[0],
        authType: "ldap",
      });
    });
  });
}
