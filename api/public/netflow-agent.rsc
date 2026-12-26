# ============================================================
# NETFLOW BILLING - MIKROTIK ROUTER AGENT
# ============================================================
#
# Purpose:
#   Connects a MikroTik router to the NetFlow Billing API.
#
# Installation:
#   Downloaded from the NetFlow API and imported by RouterOS.
#
# Architecture:
#   MikroTik Agent <---- HTTPS ----> NetFlow API (Render)
#
# Important:
#   This is a TEMPLATE. The provisioning endpoint must replace:
#     __ROUTER_ID__
#     __AGENT_TOKEN__
#     __API_BASE_URL__
#
#   Do not distribute this template with placeholder values.
#
# RouterOS target: v7
# ============================================================

# -------------------- CONFIGURATION --------------------------
#
# Shared settings are supplied by the NetFlow API provisioning process.
# Router-specific values are generated separately for each MikroTik.
#
:global nfFrontendUrl "__FRONTEND_URL__"
:global nfApiBase "__API_BASE_URL__"
:global nfRouterId "__ROUTER_ID__"
:global nfPortalToken "__PORTAL_TOKEN__"
:global nfAgentToken "__AGENT_TOKEN__"
:global nfAgentVersion "1.0.0"

# -------------------- INSTALLATION ---------------------------

# Remove previous copies so repeated installation is safe.
:do {
    /system scheduler remove [find name="netflow-agent-scheduler"]
} on-error={}

:do {
    /system script remove [find name="netflow-agent"]
} on-error={}

# -------------------- NETFLOW HOTSPOT LOGIN INSTALLATION --------------------
# Install the personalized portal page in the active HotSpot profile.
# Preserve the original login.html as a backup.

:global nfApiBase
:global nfAgentToken

:local hotspotServers [/ip hotspot find where disabled=no]

:if ([:len $hotspotServers] = 0) do={
    :log warning "NetFlow: No enabled HotSpot server found"
} else={
    :local hsServer [:pick $hotspotServers 0]
    :local hsProfile [/ip hotspot get $hsServer profile]
    :local profileId [/ip hotspot profile find where name=$hsProfile]

    :if ([:len $profileId] = 0) do={
        :log error "NetFlow: HotSpot profile not found"
    } else={
        :local htmlDir [/ip hotspot profile get $profileId html-directory]

        :if (($htmlDir = "") || ($htmlDir = "none")) do={
            :log error "NetFlow: HotSpot html-directory is not configured"
        } else={
            :local loginPath ($htmlDir . "/login.html")
            :local backupPath ($loginPath . ".netflow-backup")
            :local loginUrl ($nfApiBase . "/router-agent/provision/" . $nfAgentToken . "/hotspot-login.html")
            :local oldLogin [/file find name=$loginPath]
            :local oldBackup [/file find name=$backupPath]
            :local safeToInstall true

            # Preserve the original page before replacing it.
            :if (([:len $oldLogin] > 0) && ([:len $oldBackup] = 0)) do={
                :do {
                    /file set $oldLogin name=$backupPath
                    :log info "NetFlow: Original HotSpot page backed up"
                } on-error={
                    :set safeToInstall false
                    :log error "NetFlow: Backup failed; existing login page was not replaced"
                }
            }

            :if ($safeToInstall = true) do={
                :local currentLogin [/file find name=$loginPath]
                :if ([:len $currentLogin] > 0) do={
                    /file remove $currentLogin
                }

                :do {
                    /tool fetch mode=https url=$loginUrl dst-path=$loginPath

                    :if ([:len [/file find name=$loginPath]] = 0) do={
                        :error "Downloaded login page was not found"
                    }

                    :log info ("NetFlow: Personalized HotSpot page installed in " . $htmlDir)
                } on-error={
                    :log error "NetFlow: Login page download failed; attempting backup restoration"

                    :local failedLogin [/file find name=$loginPath]
                    :if ([:len $failedLogin] > 0) do={
                        /file remove $failedLogin
                    }

                    :local restoreBackup [/file find name=$backupPath]
                    :if ([:len $restoreBackup] > 0) do={
                        :do {
                            /file set $restoreBackup name=$loginPath
                            :log warning "NetFlow: Original login page restored"
                        } on-error={
                            :log error "NetFlow: Restore failed; backup remains on router"
                        }
                    }
                }
            }
        }
    }
}

# -------------------- AGENT WORKER ---------------------------

/system script add name="netflow-agent" policy=read,write,test source={

    # Load configuration.
    :global nfRouterId
    :global nfAgentToken
    :global nfApiBase
    :global nfAgentVersion

    # Prevent overlapping executions.
    :global nfAgentRunning

    :if ($nfAgentRunning = true) do={
        :log warning "NetFlow: Previous agent run is still active"
        :return
    }

    :set nfAgentRunning true

    :do {

        # Common authentication header.
        :local authHeader ("Authorization: Bearer " . $nfAgentToken)

        # ----------------------------------------------------
        # 1. HEARTBEAT
        # ----------------------------------------------------
        # Tell NetFlow that this router is online.
        # The API records the last-seen time and agent version.

        :local heartbeatBody ("{\"version\":\"" . $nfAgentVersion . "\"}")

        :local heartbeatResult [/tool fetch \
            url=($nfApiBase . "/router-agent/" . $nfRouterId . "/heartbeat") \
            http-method=post \
            http-header-field=($authHeader . ",Content-Type: application/json") \
            http-data=$heartbeatBody \
            output=user \
            as-value]

        :log info "NetFlow: Heartbeat sent"

        # ----------------------------------------------------
        # 2. FETCH PENDING OPERATIONS
        # ----------------------------------------------------
        # The API returns operations assigned to this router.
        # Only operations claimed by this agent should execute.

        :local operationsResult [/tool fetch \
            url=($nfApiBase . "/router-agent/" . $nfRouterId . "/operations") \
            http-method=get \
            http-header-field=$authHeader \
            output=user \
            as-value]

        :local responseData ($operationsResult->"data")
        :local responseJson [:deserialize from=json value=$responseData]

        :local operations ($responseJson->"operations")

        # ----------------------------------------------------
        # 3. PROCESS OPERATIONS
        # ----------------------------------------------------

        :foreach operation in=$operations do={

            :local operationId ($operation->"id")
            :local operationType ($operation->"type")
            :local payload ($operation->"payload")

            :local success false
            :local errorMessage "Unsupported operation"

            :log info ("NetFlow: Processing operation " . $operationId . " (" . $operationType . ")")

            # ------------------------------------------------
            # HOTSPOT: CREATE USER
            # ------------------------------------------------
            :if ($operationType = "CREATE_HOTSPOT_USER") do={

                :local username ($payload->"username")
                :local password ($payload->"password")
                :local profile ($payload->"profile")

                :if (($username != nil) && ($password != nil)) do={

                    :do {
                        # Remove an existing user with the same name.
                        :do {
                            /ip hotspot user remove [find name=$username]
                        } on-error={}

                        # Create the subscriber account.
                        :if ($profile != nil) do={
                            /ip hotspot user add \
                                name=$username \
                                password=$password \
                                profile=$profile \
                                comment=("NetFlow subscriber " . $username)
                        } else={
                            /ip hotspot user add \
                                name=$username \
                                password=$password \
                                comment=("NetFlow subscriber " . $username)
                        }

                        :set success true
                        :set errorMessage ""
                    } on-error={
                        :set errorMessage "RouterOS could not create HotSpot user"
                    }

                } else={
                    :set errorMessage "Missing username or password in operation payload"
                }
            }

            # ------------------------------------------------
            # HOTSPOT: DELETE USER
            # ------------------------------------------------
            :if ($operationType = "DELETE_HOTSPOT_USER") do={

                :local username ($payload->"username")

                :if ($username != nil) do={
                    :do {
                        /ip hotspot user remove [find name=$username]
                        :set success true
                        :set errorMessage ""
                    } on-error={
                        :set errorMessage "RouterOS could not delete HotSpot user"
                    }
                } else={
                    :set errorMessage "Missing username"
                }
            }

            # ------------------------------------------------
            # HOTSPOT: DISABLE SUBSCRIBER
            # ------------------------------------------------
            :if ($operationType = "DISABLE_SUBSCRIBER") do={

                :local username ($payload->"username")

                :if ($username != nil) do={
                    :do {
                        /ip hotspot user disable [find name=$username]
                        :set success true
                        :set errorMessage ""
                    } on-error={
                        :set errorMessage "RouterOS could not disable subscriber"
                    }
                } else={
                    :set errorMessage "Missing username"
                }
            }

            # ------------------------------------------------
            # HOTSPOT: ENABLE SUBSCRIBER
            # ------------------------------------------------
            :if ($operationType = "ENABLE_SUBSCRIBER") do={

                :local username ($payload->"username")

                :if ($username != nil) do={
                    :do {
                        /ip hotspot user enable [find name=$username]
                        :set success true
                        :set errorMessage ""
                    } on-error={
                        :set errorMessage "RouterOS could not enable subscriber"
                    }
                } else={
                    :set errorMessage "Missing username"
                }
            }

            # ------------------------------------------------
            # 4. ACKNOWLEDGE OPERATION
            # ------------------------------------------------
            # Report the execution result to NetFlow.
            # The API controls completion and retry status.

            :local escapedError $errorMessage
            :local ackBody

            :if ($success = true) do={
                :set ackBody "{\"success\":true}"
            } else={
                # Keep the error message simple for JSON safety.
                :set ackBody "{\"success\":false,\"error\":\"Operation failed or unsupported\"}"
            }

            :do {
                /tool fetch \
                    url=($nfApiBase . "/router-agent/" . $nfRouterId . "/operations/" . $operationId . "/ack") \
                    http-method=post \
                    http-header-field=($authHeader . ",Content-Type: application/json") \
                    http-data=$ackBody \
                    output=user

                :if ($success = true) do={
                    :log info ("NetFlow: Operation completed " . $operationId)
                } else={
                    :log error ("NetFlow: Operation failed " . $operationId)
                }

            } on-error={
                :log error ("NetFlow: Could not acknowledge operation " . $operationId)
            }
        }

    } on-error={
        :log error "NetFlow: Agent communication or processing error"
    }

    # Release the overlap protection.
    :set nfAgentRunning false
}

# -------------------- AUTOMATIC EXECUTION --------------------

# Run every 30 seconds.
# The scheduler survives router reboots.

:do {
    /system scheduler add \
        name="netflow-agent-scheduler" \
        start-time=startup \
        interval=30s \
        on-event="/system script run netflow-agent" \
        policy=read,write,test
} on-error={
    :log error "NetFlow: Could not create agent scheduler"
}

# Run immediately after installation.
:delay 2s
/system script run netflow-agent

:log info "NetFlow: Agent installation completed"
