-- Blood cleans up DistributedDiscussion's recordings as the Scala app's server does ('waiting' to 'ready' or 'raw'). It first
-- takes one by making it 'making', which the Scala app's queries leave alone, so the two never clean up the same one. The
-- Scala app's own history is untouched: it never writes this state.
ALTER TABLE distributed_discussion.segments DROP CONSTRAINT IF EXISTS segments_state_check;
ALTER TABLE distributed_discussion.segments ADD CONSTRAINT segments_state_check CHECK (state IN ('waiting', 'making', 'ready', 'raw'));
