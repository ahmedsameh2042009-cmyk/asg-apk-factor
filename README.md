# ASG APK Factory
Run the "Build APK" workflow (workflow_dispatch) with job_id, url, app_name, template (1-5), optional logo_url.
Result: GitHub Release `job-<job_id>` with `app-<job_id>.apk`. Each build gets a unique applicationId `com.asg.<slug><hash>`.
Secrets (optional, recommended): KEYSTORE_B64, KEYSTORE_PASS (one stable signing key). Without them a throwaway key is used per build.
