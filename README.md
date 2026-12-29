# LivCast website

This is a static HTML/CSS/JavaScript site. GitHub Pages or Netlify can serve it; Netlify is
also configured for the included serverless activation endpoints.

## Pricing and checkout

The homepage lists the free LivCast Mini Pro tier plus one-time Android ($19), Windows Studio ($49), and Pro Bundle ($59) prices. Regional PPP adjustments are intended to apply through Dodo Payments.

Dodo checkout URLs are not configured yet. The three paid pricing cards have `data-dodo-checkout` identifiers and temporarily route visitors to `/contact?plan=...`; replace their `href` values with the corresponding Dodo checkout URLs when available.

The Netlify Paddle webhook and activation endpoints remain legacy code and are not connected to the pricing cards.

## Downloads

Mini Pro download badges link to Uptodown. The Windows Studio ZIP is published as the
`LivCast-Studio-Windows.zip` asset in the GitHub `release` release and linked from both
`index.html` and `thank-you/index.html`. The current asset is 272,195,801 bytes
(272.2 MB) with SHA-256
`e3cec00d9f2ab3989ec2b82883666647f52633ec1d5d7a31aff6fb3b4be7ad7c`.
