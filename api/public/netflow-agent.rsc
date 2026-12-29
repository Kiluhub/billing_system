# ============================================================
# NETFLOW BILLING - MIKROTIK ROUTER AGENT
# RouterOS v7
# ============================================================

# CONFIGURATION - populated by the provisioning API
:global nfFrontendUrl "__FRONTEND_URL__"
:global nfApiBase "__API_BASE_URL__"
:global nfRouterId "__ROUTER_ID__"
:global nfPortalToken "__PORTAL_TOKEN__"
:global nfAgentToken "__AGENT_TOKEN__"
:global nfAgentVersion "1.0.0"

# Remove previous scheduler and agent script
:do {
    /system scheduler remove [find name="netflow-agent-scheduler"]
} on-error={}

:do {
    /system script remove [find name="netflow-agent"]
} on-error={}

# ============================================================
# HOTSPOT LOGIN PAGE INSTALLATION
# ============================================================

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

            :if (([:len $oldLogin] > 0) && ([:len $oldBackup] = 0)) do={
                :do {
                    /file set $oldLogin name=$backupPath
                    :log info "NetFlow: Original HotSpot page backed up"
                } on-error={
                    :set safeToInstall false
                    :log error "NetFlow: Backup failed; existing page preserved"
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

                    :log info "NetFlow: Personalized HotSpot page installed"
                } on-error={
                    :log error "NetFlow: Login page download failed; restoring backup"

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
                            :log error "NetFlow: Backup restoration failed"
                        }
                    }
                }
            }
        }
    }
}

# ============================================================
# AGENT WORKER
# ============================================================

/system script add name="netflow-agent" policy=read,write,test source={

    :global nfRouterId
    :global nfAgentToken
    :global nfApiBase
    :global nfAgentVersion
    :global nfAgentRunning

    # Prevent overlapping executions
    :if ($nfAgentRunning = true) do={
        :log warning "NetFlow: Previous agent run still active"
        :return
    }

    :set nfAgentRunning true

    :local authHeader ("Authorization: Bearer " . $nfAgentToken)

    # --------------------------------------------------------
    # HEARTBEAT - independent request
    # --------------------------------------------------------

    :do {
        :local heartbeatBody ("{\"version\":\"" . $nfAgentVersion . "\"}")

        /tool fetch \
            url=($nfApiBase . "/router-agent/" . $nfRouterId . "/heartbeat") \
            http-method=post \
            http-header-field=($authHeader . ",Content-Type: application/json") \
            http-data=$heartbeatBody \
            output=none

        :log info "NetFlow: Heartbeat accepted by API"

    } on-error={
        :log error "NetFlow: Heartbeat failed; retrying next cycle"
    }

    # --------------------------------------------------------
    # FETCH AND PROCESS OPERATIONS
    # --------------------------------------------------------

    :do {
        :local operationsResult [/tool fetch \
            url=($nfApiBase . "/router-agent/" . $nfRouterId . "/operations") \
            http-method=get \
            http-header-field=$authHeader \
            output=user \
            as-value]

        :local responseData ($operationsResult->"data")
        :local responseJson [:deserialize from=json value=$responseData]
        :local operations ($responseJson->"operations")

        :if ([:typeof $operations] != "array") do={
            :error "Invalid operations response"
        }

        :foreach operation in=$operations do={

            :local operationId ($operation->"id")
            :local operationType ($operation->"type")
            :local payload ($operation->"payload")
            :local success false
            :local errorMessage "Unsupported operation"

            :log info ("NetFlow: Processing " . $operationType . " " . $operationId)

            # CREATE HOTSPOT USER
            :if ($operationType = "CREATE_HOTSPOT_USER") do={

                :local username ($payload->"username")
                :local password ($payload->"password")
                :local profile ($payload->"profile")

                :if (($username != nil) && ($password != nil)) do={

                    :do {
                        :do {
                            /ip hotspot user remove [find name=$username]
                        } on-error={}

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
                    :set errorMessage "Missing username or password"
                }
            }

            # DELETE HOTSPOT USER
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

            # DISABLE SUBSCRIBER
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

            # ENABLE SUBSCRIBER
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

            # ACKNOWLEDGE OPERATION
            :local ackBody

            :if ($success = true) do={
                :set ackBody "{\"success\":true}"
            } else={
                :set ackBody "{\"success\":false,\"error\":\"Operation failed or unsupported\"}"
            }

            :do {
                /tool fetch \
                    url=($nfApiBase . "/router-agent/" . $nfRouterId . "/operations/" . $operationId . "/ack") \
                    http-method=post \
                    http-header-field=($authHeader . ",Content-Type: application/json") \
                    http-data=$ackBody \
                    output=none

                :if ($success = true) do={
                    :log info ("NetFlow: Operation completed " . $operationId)
                } else={
                    :log error ("NetFlow: Operation failed " . $operationId . " - " . $errorMessage)
                }

            } on-error={
                :log error ("NetFlow: Acknowledgement failed for " . $operationId)
            }
        }

    } on-error={
        :log error "NetFlow: Operation polling failed; will retry next cycle"
    }

    # Release overlap protection
    :set nfAgentRunning false
}

# ============================================================
# AUTOMATIC EXECUTION
# ============================================================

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

# Run immediately
:delay 2s
/system script run netflow-agent

:log info "NetFlow: Agent installation completed"
