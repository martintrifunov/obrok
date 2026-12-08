import jwt from "jsonwebtoken";

const verifyJWT = (req, res, next) => {
  const authHeader = req.headers.authorization || req.headers.Authorization;

  if (!authHeader?.startsWith("Bearer ")) return res.sendStatus(401);

  const token = authHeader.split(" ")[1];

  jwt.verify(
    token,
    process.env.ACCESS_TOKEN_SECRET,
    { algorithms: ["HS256"] },
    (err, decoded) => {
      if (err || !decoded?.UserInfo) return res.sendStatus(401);
      res.setHeader("Cache-Control", "no-store");
      res.setHeader("Pragma", "no-cache");
      req.user = decoded.UserInfo.username;
      req.role = decoded.UserInfo.role;
      next();
    },
  );
};

export default verifyJWT;
