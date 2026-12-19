import { createRemoteJWKSet, jwtVerify } from 'jose';

let cachedIssuer;
let keys;

// Only a configured Cloudflare team can supply keys. jose caches and rotates the JWKS.
function publicKeys(issuer) {
	if (cachedIssuer !== issuer) {
		keys = createRemoteJWKSet(new URL(issuer + '/cdn-cgi/access/certs'));
		cachedIssuer = issuer;
	}
	return keys;
}

export function accessEnabled(env) {
	return env.access_sso !== undefined && env.access_sso !== false;
}

export async function verifyAccess(request, env) {
	const { team, aud, email } = env.access_sso ?? {};
	const assertion = request.headers.get('Cf-Access-Jwt-Assertion');
	if (!assertion || !env.admin || typeof team !== 'string' || !/^[a-z0-9-]+$/.test(team)
		|| typeof aud !== 'string' || !aud || typeof email !== 'string' || !email) {
		return false;
	}

	const issuer = 'https://' + team + '.cloudflareaccess.com';
	try {
		const { payload } = await jwtVerify(assertion, publicKeys(issuer), {
			issuer, audience: aud, algorithms: ['RS256'],
			requiredClaims: ['exp', 'email', 'sub']
		});
		return payload.type === 'app' && typeof payload.sub === 'string' && payload.sub.length > 0
			&& typeof payload.email === 'string'
			&& payload.email.toLowerCase() === email.toLowerCase();
	} catch {
		// Includes invalid/expired assertions and unavailable keys. Never fall back to a header.
		return false;
	}
}
