const functions = require("firebase-functions");
const admin = require("firebase-admin");

admin.initializeApp();
const db = admin.firestore();

function generateOtp() {
  return Math.floor(100000 + Math.random() * 900000).toString();
}

exports.sendOtp = functions.https.onCall(async (data, context) => {
  const deviceToken = data && data.deviceToken;
  const userId = data && data.userId; // optional scoping for storing OTPs

  if (!deviceToken) {
    throw new functions.https.HttpsError("invalid-argument", "deviceToken is required");
  }

  const otp = generateOtp();
  const expiresAt = admin.firestore.Timestamp.fromDate(new Date(Date.now() + 5 * 60 * 1000));

  const docId = userId || deviceToken;
  await db.collection("otps").doc(docId).set({ otp, expiresAt }, { merge: true });

  await admin.messaging().send({
    token: deviceToken,
    notification: {
      title: "Your OTP",
      body: otp,
    },
    android: { priority: "high" },
    apns: { payload: { aps: { sound: "default" } } },
    data: { type: "otp" },
  });

  return { success: true };
});

exports.verifyOtp = functions.https.onCall(async (data, context) => {
  const deviceToken = data && data.deviceToken;
  const userId = data && data.userId;
  const otp = data && data.otp;

  if (!otp) {
    throw new functions.https.HttpsError("invalid-argument", "otp is required");
  }

  const docId = userId || deviceToken;
  if (!docId) {
    throw new functions.https.HttpsError("invalid-argument", "deviceToken or userId is required");
  }

  const doc = await db.collection("otps").doc(docId).get();
  if (!doc.exists) {
    throw new functions.https.HttpsError("not-found", "OTP not found");
  }

  const dataObj = doc.data();
  const storedOtp = dataObj.otp;
  const expiresAt = dataObj.expiresAt;

  if (expiresAt.toDate().getTime() < Date.now()) {
    throw new functions.https.HttpsError("deadline-exceeded", "OTP expired");
  }
  if (storedOtp !== otp) {
    throw new functions.https.HttpsError("permission-denied", "Invalid OTP");
  }

  await db.collection("otps").doc(docId).delete();

  return { valid: true };
});
