const express = require('express');
const admin = require('firebase-admin');
const cors = require('cors');

// Ensure GOOGLE_APPLICATION_CREDENTIALS env var points to a service account JSON
// when running on your hosting platform.
admin.initializeApp();
const db = admin.firestore();

const app = express();
app.use(cors());
app.use(express.json());

function generateOtp() {
  return Math.floor(100000 + Math.random() * 900000).toString();
}

app.post('/sendOtp', async (req, res) => {
  try {
    const { deviceToken, userId } = req.body || {};
    if (!deviceToken) return res.status(400).json({ error: 'deviceToken required' });

    const otp = generateOtp();
    const expiresAt = admin.firestore.Timestamp.fromDate(new Date(Date.now() + 5 * 60 * 1000));
    const docId = userId || deviceToken;
    await db.collection('otps').doc(docId).set({ otp, expiresAt }, { merge: true });

    await admin.messaging().send({
      token: deviceToken,
      notification: { title: 'Your OTP', body: otp },
      android: { priority: 'high' },
      apns: { payload: { aps: { sound: 'default' } } },
      data: { type: 'otp' },
    });

    res.json({ success: true });
  } catch (e) {
    res.status(500).json({ error: e.message || 'sendOtp failed' });
  }
});

app.post('/verifyOtp', async (req, res) => {
  try {
    const { deviceToken, userId, otp } = req.body || {};
    if (!otp) return res.status(400).json({ error: 'otp required' });
    const docId = userId || deviceToken;
    if (!docId) return res.status(400).json({ error: 'deviceToken or userId required' });

    const doc = await db.collection('otps').doc(docId).get();
    if (!doc.exists) return res.status(404).json({ error: 'OTP not found' });

    const data = doc.data();
    if (data.expiresAt.toDate().getTime() < Date.now()) return res.status(410).json({ error: 'OTP expired' });
    if (data.otp !== otp) return res.status(403).json({ error: 'Invalid OTP' });

    await db.collection('otps').doc(docId).delete();
    res.json({ valid: true });
  } catch (e) {
    res.status(500).json({ error: e.message || 'verifyOtp failed' });
  }
});

const port = process.env.PORT || 3000;
app.listen(port, () => {
  console.log(`Server listening on port ${port}`);
});


