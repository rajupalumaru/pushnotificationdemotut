const express = require('express');
const admin = require('firebase-admin');
const cors = require('cors');
const fs = require('fs');
const path = require('path');

// Initialize Firebase Admin with better error handling
let db;
let firebaseInitialized = false;

try {
  let initialized = false;
  
  // Try to initialize with service account from environment variable (for Railway/Vercel)
  if (process.env.FIREBASE_SERVICE_ACCOUNT) {
    try {
      const serviceAccount = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT);
      admin.initializeApp({
        credential: admin.credential.cert(serviceAccount)
      });
      console.log('✓ Firebase Admin initialized with FIREBASE_SERVICE_ACCOUNT env var');
      initialized = true;
    } catch (e) {
      console.error('✗ Failed to parse FIREBASE_SERVICE_ACCOUNT:', e.message);
    }
  } 
  
  // Use GOOGLE_APPLICATION_CREDENTIALS path (for Render with secret file or local)
  if (!initialized && process.env.GOOGLE_APPLICATION_CREDENTIALS) {
    try {
      const credPath = process.env.GOOGLE_APPLICATION_CREDENTIALS;
      console.log('Checking for credentials file at:', credPath);
      
      if (!fs.existsSync(credPath)) {
        throw new Error(`Credentials file not found at: ${credPath}`);
      }
      
      const credContent = JSON.parse(fs.readFileSync(credPath, 'utf8'));
      if (!credContent.project_id) {
        throw new Error('Service account JSON missing project_id field');
      }
      
      admin.initializeApp({
        credential: admin.credential.cert(credContent)
      });
      console.log('✓ Firebase Admin initialized with GOOGLE_APPLICATION_CREDENTIALS');
      console.log('✓ Project ID:', credContent.project_id);
      initialized = true;
    } catch (e) {
      console.error('✗ Failed to initialize with GOOGLE_APPLICATION_CREDENTIALS:', e.message);
      console.error('  Make sure the file exists and is valid JSON with project_id');
    }
  }
  
  // Fallback: try to find service-account-key.json in server folder
  if (!initialized) {
    try {
      const localCredPath = path.join(__dirname, 'service-account-key.json');
      console.log('Trying local credentials file at:', localCredPath);
      
      if (fs.existsSync(localCredPath)) {
        const credContent = JSON.parse(fs.readFileSync(localCredPath, 'utf8'));
        admin.initializeApp({
          credential: admin.credential.cert(credContent)
        });
        console.log('✓ Firebase Admin initialized with local service-account-key.json');
        console.log('✓ Project ID:', credContent.project_id);
        initialized = true;
      } else {
        console.warn('⚠ Local service-account-key.json not found');
      }
    } catch (e) {
      console.error('✗ Failed to initialize with local credentials:', e.message);
    }
  }
  
  if (!initialized) {
    throw new Error('Could not initialize Firebase Admin. Please provide service account credentials.');
  }
  
  // Test Firestore connection
  db = admin.firestore();
  console.log('✓ Firestore initialized successfully');
  firebaseInitialized = true;
  
} catch (error) {
  console.error('✗ Firebase Admin initialization error:', error.message);
  console.error('  Server will start but Firebase features will be disabled');
  console.error('  To fix:');
  console.error('  1. Download service account JSON from Firebase Console');
  console.error('  2. Save it as server/service-account-key.json');
  console.error('  3. Or set GOOGLE_APPLICATION_CREDENTIALS env var');
  firebaseInitialized = false;
}

const app = express();
app.use(cors());
app.use(express.json());

// Root endpoint
app.get('/', (req, res) => {
  res.json({ 
    message: 'OTP Server is running',
    firebaseInitialized,
    timestamp: new Date().toISOString()
  });
});

// Health check endpoint
app.get('/health', (req, res) => {
  res.json({ 
    status: 'ok', 
    firebaseInitialized,
    timestamp: new Date().toISOString() 
  });
});

function generateOtp() {
  return Math.floor(100000 + Math.random() * 900000).toString();
}

app.post('/sendOtp', async (req, res) => {
  try {
    console.log('=== sendOtp endpoint called ===');
    
    if (!firebaseInitialized) {
      console.error('Firebase not initialized');
      return res.status(500).json({ 
        error: 'Firebase Admin not initialized. Please check FIREBASE_SERVICE_ACCOUNT environment variable.',
        firebaseInitialized: false
      });
    }

    const { deviceToken, userId } = req.body || {};
    console.log('Request body received:', { 
      deviceToken: deviceToken ? deviceToken.substring(0, 20) + '...' : 'missing',
      userId: userId || 'not provided'
    });
    
    if (!deviceToken) {
      console.error('deviceToken missing in request');
      return res.status(400).json({ error: 'deviceToken required' });
    }

    const otp = generateOtp();
    console.log('Generated OTP:', otp);
    
    const expiresAt = admin.firestore.Timestamp.fromDate(new Date(Date.now() + 5 * 60 * 1000));
    const docId = userId || deviceToken;
    console.log('Document ID:', docId.substring(0, 20) + '...');
    
    try {
      console.log('Step 1: Saving OTP to Firestore...');
      await db.collection('otps').doc(docId).set({ otp, expiresAt }, { merge: true });
      console.log('✓ OTP saved to Firestore successfully');
    } catch (firestoreError) {
      console.error('✗ Firestore error:', firestoreError.message);
      throw new Error(`Failed to save OTP to Firestore: ${firestoreError.message}`);
    }

    try {
      console.log('Step 2: Sending FCM notification...');
      const message = {
        token: deviceToken,
        notification: { title: 'Your OTP', body: otp },
        android: { priority: 'high' },
        apns: { payload: { aps: { sound: 'default' } } },
        data: { type: 'otp' },
      };
      const response = await admin.messaging().send(message);
      console.log('✓ FCM notification sent successfully. Message ID:', response);
    } catch (fcmError) {
      console.error('✗ FCM error:', fcmError.message);
      console.error('FCM error code:', fcmError.code);
      // Still return success if OTP was saved, but log the FCM error
      console.warn('Warning: OTP saved but FCM notification failed');
    }

    console.log('=== sendOtp completed successfully ===');
    res.json({ 
      success: true,
      message: 'OTP generated and saved. Check notification panel.'
    });
  } catch (e) {
    console.error('=== sendOtp ERROR ===');
    console.error('Error message:', e.message);
    console.error('Error stack:', e.stack);
    res.status(500).json({ 
      error: e.message || 'sendOtp failed',
      errorCode: e.code || 'UNKNOWN',
      details: process.env.NODE_ENV === 'development' ? e.stack : undefined
    });
  }
});

app.post('/verifyOtp', async (req, res) => {
  try {
    if (!firebaseInitialized) {
      return res.status(500).json({ 
        error: 'Firebase Admin not initialized. Please check FIREBASE_SERVICE_ACCOUNT environment variable.',
        firebaseInitialized: false
      });
    }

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
    console.error('verifyOtp error:', e);
    res.status(500).json({ error: e.message || 'verifyOtp failed' });
  }
});

const port = process.env.PORT || 3000;
app.listen(port, () => {
  console.log(`Server listening on port ${port}`);
});


