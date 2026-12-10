## Decisions

- **Delete, not hide.** A thread holding only our comments is deleted comment by comment (newest first); deleting its last comment removes the thread. Resolved threads go too: an accepted suggestion is in the PR branch (commit with `Judo-PR-Review: accepted`), and every accepted line key is in the newest review's accepted marker.
- **Keep conversations.** A thread where anyone else wrote stays, with our ruling reply.
- **Old review bodies.** Our earlier reviews with a head marker get the one-line body; only the newest review keeps the head and accepted markers, which is all our-turn selection and acceptance need.
- **Order.** Cleanup runs in `feedback` right before posting, after `accept` applied this run's accepted threads.
