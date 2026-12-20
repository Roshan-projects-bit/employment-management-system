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
        stage('Backend Build & Test') {
            steps {
                dir('backend/e-m-s') {
                    powershell '''
                        $ErrorActionPreference = 'Stop'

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
                        -t "$backendImage:$env:BUILD_NUMBER" `
                        -t "$backendImage:latest" `
                        ./backend/e-m-s

                    if ($LASTEXITCODE -ne 0) {
                        throw "Backend Docker build failed."
                    }

                    docker build `
                        -t "$frontendImage:$env:BUILD_NUMBER" `
                        -t "$frontendImage:latest" `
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
                        passwordVariable: 'DOCKERHUB_TOKEN'
                    )
                ]) {
                    powershell '''
                        $ErrorActionPreference = 'Stop'

                        $env:DOCKERHUB_TOKEN |
                            docker login -u $env:DOCKERHUB_USER --password-stdin

                        if ($LASTEXITCODE -ne 0) {
                            throw "Docker Hub login failed."
                        }

                        $backendImage = "$env:DOCKERHUB_NAMESPACE/ems-backend"
                        $frontendImage = "$env:DOCKERHUB_NAMESPACE/ems-frontend"

                        docker push "$backendImage:$env:BUILD_NUMBER"
                        if ($LASTEXITCODE -ne 0) {
                            throw "Backend image push failed."
                        }

                        docker push "$backendImage:latest"
                        if ($LASTEXITCODE -ne 0) {
                            throw "Backend latest push failed."
                        }

                        docker push "$frontendImage:$env:BUILD_NUMBER"
                        if ($LASTEXITCODE -ne 0) {
                            throw "Frontend image push failed."
                        }

                        docker push "$frontendImage:latest"
                        if ($LASTEXITCODE -ne 0) {
                            throw "Frontend latest push failed."
                        }

                        docker logout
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
                        passwordVariable: 'DOCKERHUB_TOKEN'
                    )
                ]) {
                    withEnv(["IMAGE_TAG=${env.BUILD_NUMBER}"]) {
                        powershell '''
                            $ErrorActionPreference = 'Stop'

                            $env:DOCKERHUB_TOKEN |
                                docker login -u $env:DOCKERHUB_USER --password-stdin

                            if ($LASTEXITCODE -ne 0) {
                                throw "Docker Hub login failed."
                            }

                            docker compose pull
                            if ($LASTEXITCODE -ne 0) {
                                throw "Failed to pull application images."
                            }

                            docker compose up -d --remove-orphans
                            if ($LASTEXITCODE -ne 0) {
                                throw "Docker Compose deployment failed."
                            }

                            docker compose ps
                            docker logout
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
