require('dotenv').config();
const axios = require('axios');
const express = require('express');
const cors = require('cors');
const connectDB = require('./config/db');
const { apiDailyLimiter, authLimiter } = require('./middleware/rateLimiter');
const appointmentRoutes = require('./routes/appointmentRoutes');
const authRoutes = require('./routes/authRoutes');
const otpRoutes = require('./routes/otpRoutes');
const errorMiddleware = require('./middleware/errorMiddleware');

const app = express();

// REQUIRED FOR MOBILE TRAFFIC & CLOUD HOSTING (Render/Heroku/AWS):
// Enables Express to read X-Forwarded-For headers from mobile network proxies
app.set('trust proxy', 1);

// Connect to MongoDB
connectDB();

// Middleware
app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Apply rate limiters
app.use('/api/', apiDailyLimiter);
app.use('/api/auth', authLimiter);

// Routes
app.use('./api/appointments', appointmentRoutes);
app.use('./api/auth', authRoutes);
app.use('./api/otp', otpRoutes);

// Temporary in-memory OTP Storage
const otpStorage = {};

// Send OTP via Fast2SMS Route
app.post('/api/otp/send-otp', async (req, res) => {
    try {
        let { phone } = req.body;
        if (!phone) {
            return res.status(400).json({ success: false, message: "Phone number is required" });
        }

        // Ensure phone number format (take last 10 digits for Indian mobile numbers)
        phone = phone.toString().trim().replace(/[^0-9]/g, '').slice(-10);

        if (phone.length !== 10) {
            return res.status(400).json({ success: false, message: "Please provide a valid 10-digit mobile number" });
        }

        // Generate a random 6-digit OTP
        const otp = Math.floor(100000 + Math.random() * 900000).toString();

        // Store OTP in memory valid for 5 minutes
        otpStorage[phone] = {
            otp,
            expires: Date.now() + 5 * 60 * 1000
        };

        console.log(`OTP generated for ${phone}: ${otp}`);

        // Trigger SMS via Fast2SMS Quick SMS Route
        const response = await axios.post(
            'https://www.fast2sms.com/dev/bulkV2',
            {
                route: 'q',
                message: `Your Alchemist Glow Studio verification code is ${otp}. Valid for 5 minutes.`,
                language: 'english',
                flash: 0,
                numbers: phone
            },
            {
                headers: {
                    'authorization': process.env.FAST2SMS_API_KEY,
                    'Content-Type': 'application/json'
                }
            }
        );

        if (response.data && response.data.return) {
            res.status(200).json({ success: true, message: "OTP sent via SMS successfully!" });
        } else {
            console.error("Fast2SMS Response Error:", response.data);
            res.status(500).json({ success: false, message: response.data?.message || "Failed to deliver SMS via gateway" });
        }

    } catch (error) {
        console.error("SMS API Error:", error.response?.data || error.message);
        res.status(500).json({ success: false, message: "Server error while sending SMS OTP" });
    }
});

// Verify OTP & Confirm Booking Route
app.post('/api/otp/verify-and-book', async (req, res) => {
    try {
        let { phone, otp, bookingDetails } = req.body;

        if (!phone || !otp) {
            return res.status(400).json({ success: false, message: "Phone number and OTP are required" });
        }

        phone = phone.toString().trim().replace(/[^0-9]/g, '').slice(-10);

        if (!otpStorage[phone]) {
            return res.status(400).json({ success: false, message: "Please request an OTP first." });
        }

        if (Date.now() > otpStorage[phone].expires) {
            delete otpStorage[phone];
            return res.status(400).json({ success: false, message: "OTP has expired. Please request a new one." });
        }

        if (otpStorage[phone].otp !== otp.toString().trim()) {
            return res.status(400).json({ success: false, message: "Invalid OTP code. Please try again." });
        }

        // Clear OTP after successful use
        delete otpStorage[phone];

        console.log("Verified booking received:", bookingDetails);

        res.status(200).json({ success: true, message: "OTP verified and appointment booked successfully!" });
    } catch (error) {
        console.error("Error verifying OTP:", error);
        res.status(500).json({ success: false, message: "Server error during verification" });
    }
});

// Health check
app.get('./api/health', (req, res) => {
    res.status(200).json({ status: 'OK', message: 'Server is running' });
});

// Error handling middleware
app.use(errorMiddleware);

const PORT = process.env.PORT || 5000;
app.listen(PORT, () => {
    console.log(`Server running on port ${PORT}`);
    console.log(`Health check: http://localhost:${PORT}/api/health`);
});