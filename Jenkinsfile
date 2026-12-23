pipeline {
    agent { 
        label 'docker'
    }

    environment {
        DOCKERHUB_NAMESPACE = 'roshandockerdesktop'
    }

    stages {
        stage('Checkout') {
            steps {
                checkout scm
                echo 'Source code checked out successfully.'
            }
        }

        stage('Verify Database Credentials') {
            steps {
                withCredentials([
                    usernamePassword(
                        credentialsId: 'ems-db-credentials',
                        usernameVariable: 'DB_USERNAME',
                        passwordVariable: 'DB_PASSWORD'
                    )
                ]) {
                    powershell '''
                        $ErrorActionPreference = 'Stop'

                        Set-Location $env:WORKSPACE

                        Write-Host "Starting PostgreSQL using Docker Compose..."

                        docker compose up -d database

                        if ($LASTEXITCODE -ne 0) {
                            throw "Failed to start PostgreSQL."
                        }

                        Write-Host "Waiting for PostgreSQL to become healthy..."

                        $healthy = $false

                        for ($i = 1; $i -le 30; $i++) {
                            $status = docker inspect --format '{{.State.Health.Status}}' ems-postgres

                            if ($LASTEXITCODE -eq 0 -and $status -eq "healthy") {
                                $healthy = $true
                                break
                            }

                            Write-Host "PostgreSQL is not ready yet. Attempt $i/30"
                            Start-Sleep -Seconds 5
                        }

                        if (-not $healthy) {
                            throw "PostgreSQL did not become healthy within 150 seconds."
                        }

                        Write-Host "PostgreSQL is healthy."
                        Write-Host "Verifying database credentials..."

                        docker exec -e "PGPASSWORD=$env:DB_PASSWORD" ems-postgres psql -h 127.0.0.1 -U $env:DB_USERNAME -d ems_db -c "SELECT 1;"

                        if ($LASTEXITCODE -ne 0) {
                            throw "Jenkins database credential verification failed."
                        }

                        Write-Host "Database credentials verified successfully."
                    '''
                }
            }
        }


        stage('Backend Build & Test') {
            steps {
                dir('backend/e-m-s') {
                    withCredentials([
                        usernamePassword(
                            credentialsId: 'ems-db-credentials',
                            usernameVariable: 'DB_USERNAME',
                            passwordVariable: 'DB_PASSWORD'
                        )
                    ]) {
                        withEnv([
                            'SPRING_DATASOURCE_URL=jdbc:postgresql://localhost:5432/ems_db',
                            'JAVA_TOOL_OPTIONS=-Duser.timezone=Asia/Kathmandu'
                        ]) {
                            powershell '''
                                $ErrorActionPreference = 'Stop'

                                # Pass Jenkins credentials to Spring Boot
                                $env:SPRING_DATASOURCE_USERNAME = $env:DB_USERNAME
                                $env:SPRING_DATASOURCE_PASSWORD = $env:DB_PASSWORD

                                Write-Host "Checking Spring datasource environment..."

                                Write-Host "DB username: $env:SPRING_DATASOURCE_USERNAME"
                                Write-Host "DB URL: $env:SPRING_DATASOURCE_URL"
                                Write-Host "Password present: $([bool]$env:SPRING_DATASOURCE_PASSWORD)"
                                Write-Host "Password length: $($env:SPRING_DATASOURCE_PASSWORD.Length)"

                                Write-Host "Testing PostgreSQL with the exact credentials..."

                                docker exec `
                                    -e "PGPASSWORD=$env:SPRING_DATASOURCE_PASSWORD" `
                                    ems-postgres `
                                    psql -h 127.0.0.1 `
                                    -U $env:SPRING_DATASOURCE_USERNAME `
                                    -d ems_db `
                                    -c "SELECT current_user;"

                                if ($LASTEXITCODE -ne 0) {
                                    throw "Database authentication failed inside backend stage."
                                }

                                Write-Host "Running Maven tests..."

                                java -version
                                mvn -version

                                mvn -B clean verify

                                if ($LASTEXITCODE -ne 0) {
                                    throw "Backend build or tests failed."
                                }
                            '''
                        }
                    }
                }
            }
        }


        // 3. Install, test and build Angular frontend
        stage('Frontend Build & Test') {
            steps {
                dir('frontend/ems') {
                    powershell '''
                        $ErrorActionPreference = 'Stop'

                        node --version
                        npm --version

                        npm ci
                        if ($LASTEXITCODE -ne 0) {
                            throw "npm ci failed."
                        }

                        npm test -- --watch=false
                        if ($LASTEXITCODE -ne 0) {
                            throw "Frontend tests failed."
                        }

                        npm run build
                        if ($LASTEXITCODE -ne 0) {
                            throw "Frontend build failed."
                        }
                    '''
                }
            }
        }

        // 4. Build Docker images
        stage('Build Docker Images') {
            steps {
                powershell '''
                    $ErrorActionPreference = 'Stop'

                    $backendImage = "$env:DOCKERHUB_NAMESPACE/ems-backend"
                    $frontendImage = "$env:DOCKERHUB_NAMESPACE/ems-frontend"

                    docker build `
                        -t "${backendImage}:$env:BUILD_NUMBER" `
                        -t "${backendImage}:latest" `
                        ./backend/e-m-s

                    if ($LASTEXITCODE -ne 0) {
                        throw "Backend Docker build failed."
                    }

                    docker build `
                        -t "${frontendImage}:$env:BUILD_NUMBER" `
                        -t "${frontendImage}:latest" `
                        ./frontend/ems

                    if ($LASTEXITCODE -ne 0) {
                        throw "Frontend Docker build failed."
                    }
                '''
            }
        }

        // 5. Push images to Docker Hub
        stage('Push to Docker Hub') {
            steps {
                withCredentials([
                    usernamePassword(
                        credentialsId: 'dockerhub-pat',
                        usernameVariable: 'DOCKERHUB_USER',
                        passwordVariable: 'DOCKERHUB_PASS'
                    )
                ]) {
                    powershell '''
                        $ErrorActionPreference = 'Stop'

                        $user = $env:DOCKERHUB_USER.Trim()
                        $pass = $env:DOCKERHUB_PASS.Trim()

                        $backendImage = "$env:DOCKERHUB_NAMESPACE/ems-backend"
                        $frontendImage = "$env:DOCKERHUB_NAMESPACE/ems-frontend"

                        # Use isolated Docker configuration
                        $env:DOCKER_CONFIG = Join-Path $env:WORKSPACE ".docker-config"

                        New-Item -ItemType Directory -Force `
                            -Path $env:DOCKER_CONFIG | Out-Null

                        # Create temporary token file without a newline
                        $tokenFile = Join-Path $env:WORKSPACE "token.tmp"

                        try {
                            [System.IO.File]::WriteAllText($tokenFile, $pass)

                            Write-Host "Logging in to Docker Hub..."

                            cmd /c "docker login --username $user --password-stdin < `"$tokenFile`""

                            $loginExit = $LASTEXITCODE

                            if ($loginExit -ne 0) {
                                throw "Docker Hub login failed."
                            }

                            Write-Host "Docker Hub login successful."

                            docker push "${backendImage}:$env:BUILD_NUMBER"
                            if ($LASTEXITCODE -ne 0) {
                                throw "Backend version push failed."
                            }

                            docker push "${backendImage}:latest"
                            if ($LASTEXITCODE -ne 0) {
                                throw "Backend latest push failed."
                            }

                            docker push "${frontendImage}:$env:BUILD_NUMBER"
                            if ($LASTEXITCODE -ne 0) {
                                throw "Frontend version push failed."
                            }

                            docker push "${frontendImage}:latest"
                            if ($LASTEXITCODE -ne 0) {
                                throw "Frontend latest push failed."
                            }

                            Write-Host "All EMS images pushed successfully."
                        }
                        finally {
                            Remove-Item $tokenFile -Force -ErrorAction SilentlyContinue
                            docker logout
                        }
                    '''
                }
            }
        }

        // 6. Deploy application using Docker Compose
        stage('Deploy') {
            steps {
                withCredentials([
                    usernamePassword(
                        credentialsId: 'dockerhub-pat',
                        usernameVariable: 'DOCKERHUB_USER',
                        passwordVariable: 'DOCKERHUB_PASS'
                    ),
                    usernamePassword(
                        credentialsId: 'ems-db-credentials',
                        usernameVariable: 'DB_USERNAME',
                        passwordVariable: 'DB_PASSWORD'
                    )
                ]) {
                    withEnv([
                        "IMAGE_TAG=${env.BUILD_NUMBER}",
                        'POSTGRES_DB=ems_db',
                        'SPRING_DATASOURCE_URL=jdbc:postgresql://database:5432/ems_db'
                    ]) {
                        powershell '''
                            $ErrorActionPreference = 'Stop'

                            # Database configuration
                            $env:POSTGRES_USER = $env:DB_USERNAME
                            $env:POSTGRES_PASSWORD = $env:DB_PASSWORD
                            $env:SPRING_DATASOURCE_USERNAME = $env:DB_USERNAME
                            $env:SPRING_DATASOURCE_PASSWORD = $env:DB_PASSWORD

                            # Docker Hub credentials
                            $user = $env:DOCKERHUB_USER.Trim()
                            $pass = $env:DOCKERHUB_PASS.Trim()

                            $tokenFile = Join-Path $env:WORKSPACE "token.tmp"

                            try {
                                # Write token without trailing newline
                                [System.IO.File]::WriteAllText($tokenFile, $pass)

                                Write-Host "Logging in to Docker Hub..."

                                cmd /c "docker login --username $user --password-stdin < `"$tokenFile`""

                                $loginExit = $LASTEXITCODE

                                if ($loginExit -ne 0) {
                                    throw "Docker Hub login failed."
                                }

                                Write-Host "Docker Hub login successful."
                                Write-Host "===== Docker diagnostics ====="

                                Write-Host "Windows user:"
                                whoami

                                Write-Host "Docker executable:"
                                where.exe docker

                                Write-Host "Docker version:"
                                docker --version

                                Write-Host "Docker Compose version:"
                                docker compose version

                                if ($LASTEXITCODE -ne 0) {
                                    throw "Docker Compose is unavailable."
                                }

                                Write-Host "User profile:"
                                $env:USERPROFILE

                                Write-Host "Docker config:"
                                $env:DOCKER_CONFIG

                                Write-Host "=============================="
                                # Validate Compose configuration
                                docker compose config

                                if ($LASTEXITCODE -ne 0) {
                                    throw "Docker Compose configuration is invalid."
                                }

                                # Pull newly built images
                                docker compose pull

                                if ($LASTEXITCODE -ne 0) {
                                    throw "Failed to pull application images."
                                }

                                # Deploy application
                                docker compose up -d --remove-orphans

                                if ($LASTEXITCODE -ne 0) {
                                    throw "Docker Compose deployment failed."
                                }

                                # Display running containers
                                docker compose ps

                                Write-Host "EMS deployment completed successfully."
                            }
                            finally {
                                Remove-Item $tokenFile -Force -ErrorAction SilentlyContinue
                                docker logout
                            }
                        '''
                    }
                }
            }
        }
    }

    post {
        success {
            echo 'CI/CD SUCCESS: EMS application deployed successfully!'
        }

        failure {
            echo 'CI/CD FAILED: Check the Jenkins console output.'
        }

        always {
            echo 'Pipeline execution completed.'
        }
    }
}