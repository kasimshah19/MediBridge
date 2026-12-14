import * as webpushNamespace from 'web-push';
const webpush = webpushNamespace.default || webpushNamespace;

const keys = webpush.generateVAPIDKeys();
console.log('# Copy these to backend/.env and Render Environment (NEVER commit keys!):');
console.log(`VAPID_PUBLIC_KEY=${keys.publicKey}`);
console.log(`VAPID_PRIVATE_KEY=${keys.privateKey}`);
console.log('VAPID_SUBJECT=mailto:support@medibridge.org');
