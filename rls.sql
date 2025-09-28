-- Enable Row Level Security on the projects table
ALTER TABLE projects ENABLE ROW LEVEL SECURITY;

-- Allow table owner (superuser) to bypass RLS
ALTER TABLE projects FORCE ROW LEVEL SECURITY;

-- Create a policy that allows users to perform all actions on their own projects
CREATE POLICY "Users can manage their own projects"
ON projects
FOR ALL
TO PUBLIC
USING (user_id = current_setting('request.user_id', true)::uuid)
WITH CHECK (user_id = current_setting('request.user_id', true)::uuid);