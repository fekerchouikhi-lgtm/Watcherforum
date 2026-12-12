import fetch from 'node-fetch';

async function testRegistration() {
  try {
    console.log("Testing registration endpoint...");
    const response = await fetch('https://social.watcheria.cloud/api/auth/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'test@watcheria.cloud',
        password: 'Password123!',
        username: 'testuser'
      })
    });
    const data = await response.json();
    console.log("Status:", response.status);
    console.log("Response:", JSON.stringify(data, null, 2));
  } catch (err) {
    console.error("Error:", err.message);
  }
}
testRegistration();
