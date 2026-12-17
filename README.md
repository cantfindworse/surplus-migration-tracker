# SURPLUS V1 → V2 migration tracker

A single static page that tracks the SURPLUS token migration vault on Base: share of V1 supply deposited, time left until deposits close, deposit history, the largest depositors, and V2 claims once they open.

Read-only. It reads the Base blockchain through public RPC endpoints and Surplus's public migration config. It never asks for a wallet and cannot move tokens. Not affiliated with Surplus Intelligence.

Everything runs in the visitor's browser; there is no server. Open `index.html` from any static host.
