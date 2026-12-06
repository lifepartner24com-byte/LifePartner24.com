export function isTemporaryDeploymentMode(
  raw: NodeJS.ProcessEnv = process.env,
): boolean {
  return raw.LP_TEMP_DEPLOYMENT_MODE === "true";
}
