(function () {
  const config = {
    environment: "[[PADDLE_ENV]]",
    token: "[[PADDLE_CLIENT_TOKEN_SANDBOX]]",
    priceId: "[[PRICE_ID_LIVCAST_PRO_MONTHLY]]",
    successUrl: "https://afrisoft.store/thank-you"
  };
  let pendingCheckout = null;

  if (!window.Paddle) return;

  if (config.environment === "sandbox") {
    Paddle.Environment.set("sandbox");
  }

  Paddle.Initialize({
    token: config.token,
    eventCallback: function (event) {
      if (event.name === "checkout.completed") {
        const email = pendingCheckout && pendingCheckout.email;
        const status = pendingCheckout && pendingCheckout.status;
        if (status) status.textContent = "Payment received. Activating...";
        if (!email) return;
        let attempts = 0;
        const timer = window.setInterval(async function () {
          attempts += 1;
          try {
            const response = await fetch("/api/activation-status?email=" + encodeURIComponent(email));
            if (response.ok) {
              const result = await response.json();
              if (result.plan && result.plan !== "basic") {
                window.clearInterval(timer);
                if (status) status.textContent = "Activated. Open LivCast and sign in with " + email + ".";
              }
            }
          } catch (_) {}
          if (attempts >= 30) {
            window.clearInterval(timer);
            if (status) status.textContent = "Payment received. Activation may take a minute. Check your email for the receipt.";
          }
        }, 1000);
      }
    }
  });

  window.buyPlan = function () {
    const emailInput = document.querySelector("#buyer-email");
    const email = emailInput ? emailInput.value.trim() : "";
    if (!email) {
      emailInput && emailInput.focus();
      alert("Please enter your email first.");
      return;
    }
    if (!emailInput.checkValidity()) {
      emailInput.reportValidity();
      return;
    }
    pendingCheckout = {
      email,
      status: emailInput.closest(".plan-card").querySelector(".checkout-status")
    };
    Paddle.Checkout.open({
      items: [{ priceId: config.priceId, quantity: 1 }],
      customer: { email: email },
      customData: { plan: "livcast_pro", email: email },
      settings: {
        displayMode: "overlay",
        theme: "dark",
        successUrl: config.successUrl
      }
    });
  };
})();
