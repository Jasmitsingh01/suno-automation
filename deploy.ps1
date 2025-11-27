# Configuration
$AWS_REGION = "us-east-1"
$AWS_ACCOUNT_ID = "<YOUR_ACCOUNT_ID>"  # Replace with your AWS account ID
$REPOSITORY_NAME = "suno-audio-lambda"
$FUNCTION_NAME = "SunoAudioFunction"
$LAMBDA_ROLE = "<YOUR_LAMBDA_ROLE_ARN>"  # Replace with your Lambda execution role ARN
$ECR_URI = "${AWS_ACCOUNT_ID}.dkr.ecr.${AWS_REGION}.amazonaws.com"

Write-Host "Starting deployment process..." -ForegroundColor Green

# Step 1: Authenticate Docker to AWS ECR
Write-Host "`n[1/7] Authenticating Docker with AWS ECR..." -ForegroundColor Cyan
aws ecr get-login-password --region $AWS_REGION | docker login --username AWS --password-stdin $ECR_URI

# Step 2: Create ECR repository (if it doesn't exist)
Write-Host "`n[2/7] Creating ECR repository..." -ForegroundColor Cyan
aws ecr create-repository --repository-name $REPOSITORY_NAME --region $AWS_REGION 2>$null
if ($LASTEXITCODE -ne 0) {
    Write-Host "Repository already exists, continuing..." -ForegroundColor Yellow
}

# Step 3: Build Docker image
Write-Host "`n[3/7] Building Docker image..." -ForegroundColor Cyan
docker build --platform linux/amd64 -t ${REPOSITORY_NAME}:latest .

if ($LASTEXITCODE -ne 0) {
    Write-Host "Docker build failed!" -ForegroundColor Red
    exit 1
}

# Step 4: Tag the image
Write-Host "`n[4/7] Tagging Docker image..." -ForegroundColor Cyan
docker tag ${REPOSITORY_NAME}:latest ${ECR_URI}/${REPOSITORY_NAME}:latest

# Step 5: Push to ECR
Write-Host "`n[5/7] Pushing image to ECR..." -ForegroundColor Cyan
docker push ${ECR_URI}/${REPOSITORY_NAME}:latest

if ($LASTEXITCODE -ne 0) {
    Write-Host "Docker push failed!" -ForegroundColor Red
    exit 1
}

# Step 6: Check if Lambda function exists
Write-Host "`n[6/7] Checking if Lambda function exists..." -ForegroundColor Cyan
$functionExists = aws lambda get-function --function-name $FUNCTION_NAME --region $AWS_REGION 2>$null

if ($LASTEXITCODE -eq 0) {
    # Update existing function
    Write-Host "Updating existing Lambda function..." -ForegroundColor Yellow
    aws lambda update-function-code `
        --function-name $FUNCTION_NAME `
        --image-uri ${ECR_URI}/${REPOSITORY_NAME}:latest `
        --region $AWS_REGION
    
    # Wait for update to complete
    Write-Host "Waiting for function update to complete..." -ForegroundColor Yellow
    aws lambda wait function-updated --function-name $FUNCTION_NAME --region $AWS_REGION
    
    # Update configuration
    aws lambda update-function-configuration `
        --function-name $FUNCTION_NAME `
        --timeout 900 `
        --memory-size 3008 `
        --region $AWS_REGION
} else {
    # Create new function
    Write-Host "Creating new Lambda function..." -ForegroundColor Yellow
    aws lambda create-function `
        --function-name $FUNCTION_NAME `
        --package-type Image `
        --code ImageUri=${ECR_URI}/${REPOSITORY_NAME}:latest `
        --role $LAMBDA_ROLE `
        --timeout 900 `
        --memory-size 3008 `
        --region $AWS_REGION `
        --environment "Variables={NODE_ENV=production,GOOGLE_CREDENTIALS='[]'}"
}

# Step 7: Create Function URL (optional - for HTTP access)
Write-Host "`n[7/7] Creating Function URL..." -ForegroundColor Cyan
$functionUrl = aws lambda create-function-url-config `
    --function-name $FUNCTION_NAME `
    --auth-type NONE `
    --region $AWS_REGION 2>$null

if ($LASTEXITCODE -eq 0) {
    Write-Host "`nFunction URL created successfully!" -ForegroundColor Green
    $functionUrl | ConvertFrom-Json | Select-Object -ExpandProperty FunctionUrl
} else {
    Write-Host "Function URL already exists or creation failed" -ForegroundColor Yellow
}

Write-Host "`n✅ Deployment completed successfully!" -ForegroundColor Green
Write-Host "Function Name: $FUNCTION_NAME" -ForegroundColor White
Write-Host "Region: $AWS_REGION" -ForegroundColor White
