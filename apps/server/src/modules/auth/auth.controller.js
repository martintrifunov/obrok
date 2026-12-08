export class AuthController {
  constructor(authService, tokenService) {
    this.authService = authService;
    this.tokenService = tokenService;
  }

  login = async (req, res) => {
    const { username, password } = req.body;
    const existingRefreshToken = req.cookies?.jwt;

    if (existingRefreshToken) {
      this.tokenService.clearRefreshTokenCookie(res);
    }

    const { accessToken, newRefreshToken } = await this.authService.login(
      username,
      password,
      existingRefreshToken,
    );

    res.setHeader("Cache-Control", "no-store");
    res.setHeader("Pragma", "no-cache");
    this.tokenService.setRefreshTokenCookie(res, newRefreshToken);
    res.status(200).json({ accessToken });
  };

  logout = async (req, res) => {
    const refreshToken = req.cookies?.jwt;
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("Pragma", "no-cache");
    this.tokenService.clearRefreshTokenCookie(res);
    await this.authService.logout(refreshToken);
    res.sendStatus(204);
  };

  refresh = async (req, res) => {
    const existingRefreshToken = req.cookies?.jwt;
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("Pragma", "no-cache");
    this.tokenService.clearRefreshTokenCookie(res);

    const { accessToken, newRefreshToken } =
      await this.authService.refresh(existingRefreshToken);

    this.tokenService.setRefreshTokenCookie(res, newRefreshToken);
    res.status(200).json({ accessToken });
  };
}
