import { useEffect, useState } from 'react';
import { Alert, PermissionsAndroid, StatusBar, StyleSheet, Text, useColorScheme, View, TextInput, TouchableOpacity } from 'react-native';
import messaging from "@react-native-firebase/messaging"
function App() {

  const [otp, setOtp] = useState('');

  const requestPermission = async ()=>{
    try {
      const result = await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS);
      console.log("result**", result)
      console.log("result**2", PermissionsAndroid.RESULTS.GRANTED)
      if(result === PermissionsAndroid.RESULTS.GRANTED){
        // request for device token
        requestToken()
      }else{
        Alert.alert("Permission Denied")
      }
    } catch (error) {
        console.log(error)
    }
  }

  const requestToken = async ()=>{
    try {
      await messaging().registerDeviceForRemoteMessages();
      const token = await messaging().getToken();
      console.log("token**", token)
    } catch (error) {
      console.log(error)
    }
  }


  useEffect(()=>{
    requestPermission()
  }, [])


  /** foreground notification */

  useEffect(() => {
    const unsubscribe = messaging().onMessage(async remoteMessage => {
      Alert.alert('A new FCM message arrived!', JSON.stringify(remoteMessage));
    });

    return unsubscribe;
  }, []);

  const requestOtp = async () => {
    try {
      await messaging().registerDeviceForRemoteMessages();
      const deviceToken = await messaging().getToken();
      console.log("deviceToken**", deviceToken);
      const API_BASE = 'https://pushnotificationdemotut-6n1m.onrender.com';// http://localhost:3000//https://pushnotificationdemotut-6n1m.onrender.com
      const response = await fetch(`${API_BASE}/sendOtp`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ deviceToken })
      });
      console.log("res**", response);
      Alert.alert('OTP Sent', 'Check your notification panel for the OTP.');
    } catch (e: any) {
      Alert.alert('Error', e?.message ?? 'Failed to send OTP');
    }
  }

  const verifyOtp = async () => {
    try {
      const deviceToken = await messaging().getToken();
      const API_BASE = 'https://pushnotificationdemotut-6n1m.onrender.com'; // e.g. https://yourapp.onrender.com
      const res = await fetch(`${API_BASE}/verifyOtp`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ deviceToken, otp })
      });
      const data: { valid?: boolean; error?: string } = await res.json();
      if (!res.ok) {
        throw new Error(data?.error || 'Verify failed');
      }
      if (data.valid) {
        Alert.alert('Success', 'OTP verified');
      }
    } catch (e: any) {
      Alert.alert('Verification failed', e?.message ?? 'Invalid OTP');
    }
  }

  return (
    <View style={styles.container}>
      <Text>Push Notification</Text>
      <TouchableOpacity onPress={requestOtp} style={styles.button}>
        <Text style={styles.buttonText}>Send OTP</Text>
      </TouchableOpacity>
      <TextInput
        value={otp}
        onChangeText={setOtp}
        placeholder="Enter OTP"
        keyboardType="number-pad"
        style={styles.input}
      />
      <TouchableOpacity onPress={verifyOtp} style={styles.button}>
        <Text style={styles.buttonText}>Verify OTP</Text>
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    justifyContent:"center",
    alignItems:'center'
  },
  input: {
    marginTop: 12,
    width: 220,
    borderWidth: 1,
    borderColor: '#ccc',
    borderRadius: 6,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  button: {
    marginTop: 16,
    backgroundColor: '#1e88e5',
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 6,
  },
  buttonText: {
    color: '#fff',
    fontWeight: '600',
  }
});

export default App;
