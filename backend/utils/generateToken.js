const jwt = require("jsonwebtoken");
const getJwtSecret = require("./jwtSecret");

/**
 * Generates a JWT token for a customer and sets it as an HttpOnly cookie.
 * @param {Object} res - Express response object
 * @param {string|Object} userId - Customer ID
 * @returns {string} - Generated JWT token
 */
const generateToken = (res, userId) => {
  const secret = getJwtSecret();
  
  const token = jwt.sign({ id: userId }, secret, {
    expiresIn: "7d"
  });

  const isProduction = process.env.NODE_ENV === "production";

  const cookieOptions = {
    httpOnly: true,
    secure: isProduction,
    sameSite: isProduction ? "none" : "lax",
    maxAge: 7 * 24 * 60 * 60 * 1000 // 7 days
  };

  res.cookie("token", token, cookieOptions);

  return token;
};

module.exports = generateToken;
