module.exports = function getJwtSecret() {
  const secret = process.env.JWT_SECRET?.trim();
  if (!secret || secret.length < 32) throw new Error("Configure a JWT secret of at least 32 characters");
  return secret;
};
