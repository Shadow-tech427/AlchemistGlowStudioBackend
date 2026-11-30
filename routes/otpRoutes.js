const express = require('express');
const router = express.Router();
// Import your appointment controller or model as needed

// Temporary in-memory store for OTPs (or save to MongoDB with an expiration)
const otpStorage = {};

// 1. Send OTP Route
router.post('/send-otp', async (req, res) => {
    try {
        const { phone } = req.body;
        if (!phone) {
            return res.status(400).json({ success: false, message: "Phone number is required" });
        }

        // Generate a random 6-digit OTP
        const otp = Math.floor(100000 + Math.random() * 900000).toString();
        otpStorage[phone] = { otp, expiresAt: Date.now() + 5 * 60 * 1000 }; // Valid for 5 mins

        // Call Fast2SMS API
        const response = await fetch("https://www.fast2sms.com/dev.bulkV2", {
            method: "POST",
            headers: { "authorization": process.env.FAST2SMS_API_KEY, "Content-Type": "application/json" },
            body: JSON.stringify({ route: "otp", variables_values: otp, numbers: phone })
        });

        const data = await response.json();
        if (data.return) {
            res.json({ success: true, message: "OTP sent successfully via Fast2SMS" });
        } else {
            res.status(500).json({ success: false, message: "Failed to dispatch SMS via Fast2SMS", error: data.message });
        }
    } catch (err) {
        console.error("SMS Send Error:", err);
        res.status(500).json({ success: false, message: "Server error sending OTP" });
    }
});

// 2. Verify OTP & Create Booking Route
router.post('/verify-and-book', async (req, res) => {
    try {
        const { phone, otp, bookingDetails } = req.body;

        const record = otpStorage[phone];
        if (!record || record.otp !== otp || Date.now() > record.expiresAt) {
            return res.status(400).json({ success: false, message: "Invalid or expired OTP code." });
        }

        // OTP is valid! Clear if from storage
        delete otpStorage[phone];

        // TODO: Save bookingDetails to your MongoDB database here using your Appointment model
        // const newAppointment = await Appointment.create(bookingDetails);

        res.json({ success: true, message: "OTP verified and appointment booked successfully!", data: bookingDetails });
    } catch (err) {
        console.error("Verification Error:", err);
        res.status(500).json({ success: false, message: "Server error during verification." });
    }
});

module.exports = router;