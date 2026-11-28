# ShopKart engineering guide

ShopKart is an SST MERN lab storefront. React calls an Express API through `frontend/src/services/api.js`; Mongoose models store customers, products and order snapshots. Customer models store wishlist and cart references. The authentication middleware resolves the signed customer, and the order controller uses a payment-provider adapter for checkout.

Trace `frontend/src/pages/Checkout.jsx` to `backend/routes/order.routes.js` and `backend/controllers/order.controller.js`. Compare checkout creation with payment verification and explain which writes follow the payment claim. Read `backend/test.js` for the disposable database and provider adapter stub.

## Interview questions

1. **What was the lab scope?** Account auth, catalogue, wishlist, cart and order checkout workflows.
2. **What is the architecture?** React and Vite render the storefront, Express serves REST, Mongoose accesses MongoDB, and Razorpay handles the payment interface.
3. **Why store order snapshots?** Order items retain checkout-time product name, amount and quantity when the catalogue later changes.
4. **How does a customer session work?** A signed token in an HttpOnly cookie identifies a customer. The API fetches that customer for protected routes.
5. **Can the server accept a bearer header?** Yes. The middleware also supports a signed bearer token when the session cookie is absent.
6. **How are passwords stored?** The customer model hashes passwords with bcrypt before persistence.
7. **How is total price established?** The server rereads product data and uses prices and validated cart quantities instead of accepting a client total.
8. **How many database lookups can order assembly require?** The current loop queries per line item. There are O(n) item lookups for n distinct cart lines.
9. **Why prefer batching catalogue reads?** One query for all requested IDs can reduce database round trips and still check each line in memory.
10. **How does provider order creation fail?** Missing configuration or provider failure returns a service error before a checkout order is saved.
11. **How does signature verification work?** The server computes HMAC-SHA256 using the stored provider order ID and payment ID, then compares equal-length buffers.
12. **Which account can verify or view an order?** The authenticated owner. Customer accounts cannot change fulfillment status.
13. **What happens when payment is verified twice?** A conditional database update claims the payment once and the repeated request gets a conflict.
14. **Do stock and payment updates form a transaction?** A MongoDB transaction covers payment state, stock and purchased cart quantities. Provider settlement runs outside the transaction and needs reconciliation after stock conflicts.
15. **What limits inventory accuracy under concurrency?** Checkout validates stock before payment. Concurrent orders can consume the same inventory before deduction.
16. **What does an invalid signature change?** It leaves the pending order and cart intact so a valid callback can still be processed.
17. **Why restrict CORS origins?** The frontend uses cookies. The API permits explicit origins and avoids granting credentialed access to arbitrary origins.
18. **Why is a test payment adapter used?** The local suite exercises verification and persistence without sending payment requests or requiring payment credentials.
19. **What can the hosted health check verify?** It confirms the API returns an HTTP response. Catalogue reads or provider tests are separate checks.
20. **What deployment config is needed?** Inject database and signing secrets, configure the frontend origin, and provide separate payment-provider keys for the intended mode.
21. **What needs credential rotation?** A database URI was included in historical source. Remove its use, revoke it at the provider and review authentication logs.

## Learning checklist

- [ ] Trace account signup, wishlisting and an order through the actual routes.
- [ ] Explain signature checking, order ownership and the remaining transaction boundary.
- [ ] Explain the test fixture and how it differs from a provider sandbox.

Guide prepared with Codex assistance. Be explicit about which contributions you originally implemented and which you reviewed or developed with assistance.
