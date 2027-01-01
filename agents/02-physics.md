# Agent 2: vehicle physics and arcade mechanics

Read `00-README.md` first. Branch `agent2/physics`.

## Build, in order
1. Four-wheel suspension: spring and damper per wheel, compression and rebound, body pitch and roll.
2. Weight transfer under braking, acceleration and cornering, affecting each axle's grip.
3. Vertical motion: take off from ramps and crests, gravity, airborne pitch and roll control, landing response and speed penalty for bad landings.
4. Banked corners and per-surface grip from `geom`.
5. Nitro refill from drifting, airtime, near misses and smashing objects.
6. Stunts driven by real state: barrel roll from a one-sided ramp, flat spin from drifting off a ramp, flip.
7. Car-to-car collisions using mass and inertia. Clear handling differences between vehicles.
8. AI handles jumps without crashing. Dynamic race events (for example final-lap shortcut opening) once agent 4 provides routes.

## Done when
New Node tests cover suspension settling, 0-100 km/h per car, braking distance, a jump and a landing, and all existing tests still pass. Same result at 30, 60 and 144 FPS input.
