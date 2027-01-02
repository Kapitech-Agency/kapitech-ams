BEGIN;
ALTER TABLE users ADD COLUMN access_level text, ADD COLUMN business_role text;
ALTER TABLE users ADD CONSTRAINT users_explicit_access_profile CHECK (
  (access_level IS NULL AND business_role IS NULL) OR
  (access_level IS NOT NULL AND business_role IS NOT NULL AND
    ((access_level='Super Admin' AND stakeholder_type='Master' AND business_role IN ('CEO','AMS Administration')) OR
     (access_level='Admin' AND stakeholder_type='Executive' AND business_role IN ('CTO','Executive Project')) OR
     (access_level='Executive' AND ((stakeholder_type='Project_Manager' AND business_role='Project Manager') OR (stakeholder_type='Operations' AND business_role IN ('Associate Project Manager','Head of Finance','Chief People Officer','Creative Director')))) OR
     (access_level='Staff' AND stakeholder_type='Operations' AND business_role IN ('Sales Officer','Creative Staff','IT Development Staff','Designer','Developer')) OR
     (access_level='Technical' AND stakeholder_type='IT_Technical' AND business_role='Systems Engineer')) AND role=business_role)
);
-- Preserve historical identities and grants. Legacy assignments require reviewed provisioning.
-- Root is an administrative identity, never implicitly the finance approval owner.
UPDATE users SET name='AMS Administration' WHERE id='usr_root_admin' AND name='Executive Master Admin';
COMMIT;
