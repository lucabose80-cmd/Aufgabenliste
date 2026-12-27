// Asks the server to notify the other members of a shared task or list. The server checks
// the ID token and the membership, and builds recipients and text itself.
export const requestPush = async (user, path, body) => {
  try {
    const idToken = await user.getIdToken();
    await fetch(path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${idToken}` },
      body: JSON.stringify(body),
    });
  } catch (err) {
    console.warn('Push-Benachrichtigung nicht gesendet:', err);
  }
};
