"use strict";
require("dotenv").config();
function readEnv() {
  const required = [
    "MONGODB_URI",
    "JWT_SECRET",
    "ADMIN_LOGIN",
    "ADMIN_PASSWORD",
  ];
  for (const key of required)
    if (!process.env[key]?.trim())
      throw new Error("Заповніть " + key + " у .env");
  if (process.env.JWT_SECRET.length < 32)
    throw new Error("JWT_SECRET: щонайменше 32 символи");
  if (process.env.ADMIN_PASSWORD.length < 12)
    throw new Error("ADMIN_PASSWORD: щонайменше 12 символів");
  return {
    mongo: process.env.MONGODB_URI,
    secret: process.env.JWT_SECRET,
    login: process.env.ADMIN_LOGIN,
    password: process.env.ADMIN_PASSWORD,
    production: process.env.NODE_ENV === "production",
    port: Number(process.env.PORT) || 3000,
  };
}
module.exports = { readEnv };

