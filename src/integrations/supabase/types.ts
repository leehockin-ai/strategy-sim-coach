export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.5"
  }
  public: {
    Tables: {
      activity_artifact_history: {
        Row: {
          actor_id: string | null
          actor_type: string
          confidence: string | null
          contribution: NonNullable<Json>
          created_at: string
          event_id: string
          id: string
          revision: number
          run_id: string
          state: NonNullable<Json>
          unresolved_ambiguity: boolean
        }
        ComputedFields: never
        Insert: {
          actor_id?: string | null
          actor_type: string
          confidence?: string | null
          contribution?: NonNullable<Json>
          created_at?: string
          event_id: string
          id?: string
          revision: number
          run_id: string
          state: NonNullable<Json>
          unresolved_ambiguity?: boolean
        }
        Update: {
          actor_id?: string | null
          actor_type?: string
          confidence?: string | null
          contribution?: NonNullable<Json>
          created_at?: string
          event_id?: string
          id?: string
          revision?: number
          run_id?: string
          state?: NonNullable<Json>
          unresolved_ambiguity?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "activity_artifact_history_event_id_run_id_fkey"
            columns: ["event_id", "run_id"]
            isOneToOne: false
            referencedRelation: "activity_events"
            referencedColumns: ["id", "run_id"]
          },
          {
            foreignKeyName: "activity_artifact_history_run_id_fkey"
            columns: ["run_id"]
            isOneToOne: false
            referencedRelation: "activity_runs"
            referencedColumns: ["id"]
          },
        ]
      }
      activity_definitions: {
        Row: {
          activity_key: string
          created_at: string
          expected_inputs: NonNullable<Json>
          id: string
          instructions: string
          intended_output: string
          intervention_id: string
          methodology_approved: boolean
          methodology_reference: NonNullable<Json>
          objective: string
          prerequisites: NonNullable<Json>
          sort_order: number
          status: string
          stop_conditions: NonNullable<Json>
          suggested_duration_minutes: number | null
          test_only: boolean
          title: string
          version: number
          workspace_config: NonNullable<Json>
          workspace_type: string
        }
        ComputedFields: never
        Insert: {
          activity_key: string
          created_at?: string
          expected_inputs?: NonNullable<Json>
          id?: string
          instructions: string
          intended_output: string
          intervention_id: string
          methodology_approved?: boolean
          methodology_reference?: NonNullable<Json>
          objective: string
          prerequisites?: NonNullable<Json>
          sort_order?: number
          status?: string
          stop_conditions?: NonNullable<Json>
          suggested_duration_minutes?: number | null
          test_only?: boolean
          title: string
          version: number
          workspace_config?: NonNullable<Json>
          workspace_type: string
        }
        Update: {
          activity_key?: string
          created_at?: string
          expected_inputs?: NonNullable<Json>
          id?: string
          instructions?: string
          intended_output?: string
          intervention_id?: string
          methodology_approved?: boolean
          methodology_reference?: NonNullable<Json>
          objective?: string
          prerequisites?: NonNullable<Json>
          sort_order?: number
          status?: string
          stop_conditions?: NonNullable<Json>
          suggested_duration_minutes?: number | null
          test_only?: boolean
          title?: string
          version?: number
          workspace_config?: NonNullable<Json>
          workspace_type?: string
        }
        Relationships: [
          {
            foreignKeyName: "activity_definitions_intervention_id_fkey"
            columns: ["intervention_id"]
            isOneToOne: false
            referencedRelation: "interventions"
            referencedColumns: ["id"]
          },
        ]
      }
      activity_event_private: {
        Row: {
          evaluator_metadata: NonNullable<Json>
          event_id: string
          participant_state: NonNullable<Json>
          reviewer_metadata: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          evaluator_metadata?: NonNullable<Json>
          event_id: string
          participant_state?: NonNullable<Json>
          reviewer_metadata?: NonNullable<Json>
        }
        Update: {
          evaluator_metadata?: NonNullable<Json>
          event_id?: string
          participant_state?: NonNullable<Json>
          reviewer_metadata?: NonNullable<Json>
        }
        Relationships: [
          {
            foreignKeyName: "activity_event_private_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: true
            referencedRelation: "activity_events"
            referencedColumns: ["id"]
          },
        ]
      }
      activity_events: {
        Row: {
          actor_id: string | null
          actor_type: string
          content: string
          event_type: string
          evidence_reference: string
          id: string
          message_id: string | null
          metadata: NonNullable<Json>
          occurred_at: string
          request_key: string
          request_payload: NonNullable<Json>
          run_id: string
          sequence: number
          simulated_time_seconds: number | null
          time_category: string | null
        }
        ComputedFields: never
        Insert: {
          actor_id?: string | null
          actor_type: string
          content?: string
          event_type: string
          evidence_reference: string
          id?: string
          message_id?: string | null
          metadata?: NonNullable<Json>
          occurred_at?: string
          request_key: string
          request_payload: NonNullable<Json>
          run_id: string
          sequence: number
          simulated_time_seconds?: number | null
          time_category?: string | null
        }
        Update: {
          actor_id?: string | null
          actor_type?: string
          content?: string
          event_type?: string
          evidence_reference?: string
          id?: string
          message_id?: string | null
          metadata?: NonNullable<Json>
          occurred_at?: string
          request_key?: string
          request_payload?: NonNullable<Json>
          run_id?: string
          sequence?: number
          simulated_time_seconds?: number | null
          time_category?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "activity_events_message_id_fkey"
            columns: ["message_id"]
            isOneToOne: false
            referencedRelation: "messages"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "activity_events_run_id_fkey"
            columns: ["run_id"]
            isOneToOne: false
            referencedRelation: "activity_runs"
            referencedColumns: ["id"]
          },
        ]
      }
      activity_external_connections: {
        Row: {
          candidate_confirmed_name: boolean
          candidate_confirmed_playbook: boolean
          candidate_confirmed_project: boolean
          confirmed_playbook_title: string | null
          confirmed_project_name: string | null
          connected_at: string
          event_id: string
          host: string
          id: string
          launch_url: string
          request_key: string
          run_id: string
          status: string
          superseded_at: string | null
          supplied_url: string
          verification_status: string
          version: number
        }
        ComputedFields: never
        Insert: {
          candidate_confirmed_name: boolean
          candidate_confirmed_playbook: boolean
          candidate_confirmed_project: boolean
          confirmed_playbook_title?: string | null
          confirmed_project_name?: string | null
          connected_at?: string
          event_id: string
          host: string
          id?: string
          launch_url: string
          request_key: string
          run_id: string
          status?: string
          superseded_at?: string | null
          supplied_url: string
          verification_status?: string
          version: number
        }
        Update: {
          candidate_confirmed_name?: boolean
          candidate_confirmed_playbook?: boolean
          candidate_confirmed_project?: boolean
          confirmed_playbook_title?: string | null
          confirmed_project_name?: string | null
          connected_at?: string
          event_id?: string
          host?: string
          id?: string
          launch_url?: string
          request_key?: string
          run_id?: string
          status?: string
          superseded_at?: string | null
          supplied_url?: string
          verification_status?: string
          version?: number
        }
        Relationships: [
          {
            foreignKeyName: "activity_external_connections_run_id_fkey"
            columns: ["run_id"]
            isOneToOne: false
            referencedRelation: "activity_runs"
            referencedColumns: ["id"]
          },
        ]
      }
      activity_run_private: {
        Row: {
          internal_configuration: NonNullable<Json>
          participant_state: NonNullable<Json>
          run_id: string
          simulation_truth_id: string | null
        }
        ComputedFields: never
        Insert: {
          internal_configuration?: NonNullable<Json>
          participant_state?: NonNullable<Json>
          run_id: string
          simulation_truth_id?: string | null
        }
        Update: {
          internal_configuration?: NonNullable<Json>
          participant_state?: NonNullable<Json>
          run_id?: string
          simulation_truth_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "activity_run_private_run_id_fkey"
            columns: ["run_id"]
            isOneToOne: true
            referencedRelation: "activity_runs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "activity_run_private_simulation_truth_id_fkey"
            columns: ["simulation_truth_id"]
            isOneToOne: false
            referencedRelation: "activity_simulation_truth"
            referencedColumns: ["id"]
          },
        ]
      }
      activity_runs: {
        Row: {
          activity_definition_id: string | null
          activity_version: number | null
          artifact_revision: number
          artifact_state: NonNullable<Json>
          assessment_reference: string | null
          candidate_id: string
          candidate_stop_rationale: string | null
          definition_snapshot: NonNullable<Json>
          elapsed_simulated_seconds: number | null
          ended_at: string | null
          external_platform: string | null
          id: string
          integration_capability_level: number | null
          intervention_id: string
          intervention_slug: string
          last_sequence: number
          required_project_name: string | null
          runtime_type: string
          scenario_id: string
          scope_context: NonNullable<Json>
          scope_revision_id: string | null
          session_id: string
          simulation_config: NonNullable<Json>
          simulation_version: number
          start_request_key: string
          started_at: string
          status: string
          stop_state: NonNullable<Json>
          time_budget_seconds: number | null
        }
        ComputedFields: never
        Insert: {
          activity_definition_id?: string | null
          activity_version?: number | null
          artifact_revision?: number
          artifact_state?: NonNullable<Json>
          assessment_reference?: string | null
          candidate_id: string
          candidate_stop_rationale?: string | null
          definition_snapshot: NonNullable<Json>
          elapsed_simulated_seconds?: number | null
          ended_at?: string | null
          external_platform?: string | null
          id?: string
          integration_capability_level?: number | null
          intervention_id: string
          intervention_slug: string
          last_sequence?: number
          required_project_name?: string | null
          runtime_type?: string
          scenario_id: string
          scope_context?: NonNullable<Json>
          scope_revision_id?: string | null
          session_id: string
          simulation_config?: NonNullable<Json>
          simulation_version?: number
          start_request_key: string
          started_at?: string
          status?: string
          stop_state?: NonNullable<Json>
          time_budget_seconds?: number | null
        }
        Update: {
          activity_definition_id?: string | null
          activity_version?: number | null
          artifact_revision?: number
          artifact_state?: NonNullable<Json>
          assessment_reference?: string | null
          candidate_id?: string
          candidate_stop_rationale?: string | null
          definition_snapshot?: NonNullable<Json>
          elapsed_simulated_seconds?: number | null
          ended_at?: string | null
          external_platform?: string | null
          id?: string
          integration_capability_level?: number | null
          intervention_id?: string
          intervention_slug?: string
          last_sequence?: number
          required_project_name?: string | null
          runtime_type?: string
          scenario_id?: string
          scope_context?: NonNullable<Json>
          scope_revision_id?: string | null
          session_id?: string
          simulation_config?: NonNullable<Json>
          simulation_version?: number
          start_request_key?: string
          started_at?: string
          status?: string
          stop_state?: NonNullable<Json>
          time_budget_seconds?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "activity_runs_activity_definition_id_fkey"
            columns: ["activity_definition_id"]
            isOneToOne: false
            referencedRelation: "activity_definitions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "activity_runs_intervention_id_fkey"
            columns: ["intervention_id"]
            isOneToOne: false
            referencedRelation: "interventions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "activity_runs_scenario_id_fkey"
            columns: ["scenario_id"]
            isOneToOne: false
            referencedRelation: "scenarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "activity_runs_scope_revision_id_fkey"
            columns: ["scope_revision_id"]
            isOneToOne: false
            referencedRelation: "scope_revisions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "activity_runs_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "sessions"
            referencedColumns: ["id"]
          },
        ]
      }
      activity_runtime_test_access: {
        Row: {
          candidate_id: string
          created_at: string
          session_id: string
        }
        ComputedFields: never
        Insert: {
          candidate_id: string
          created_at?: string
          session_id: string
        }
        Update: {
          candidate_id?: string
          created_at?: string
          session_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "activity_runtime_test_access_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: true
            referencedRelation: "sessions"
            referencedColumns: ["id"]
          },
        ]
      }
      activity_simulation_truth: {
        Row: {
          activity_definition_id: string
          challenge_moments: NonNullable<Json>
          created_at: string
          id: string
          participant_knowledge: NonNullable<Json>
          participant_motivations: NonNullable<Json>
          reveal_conditions: NonNullable<Json>
          scenario_id: string
          truth: NonNullable<Json>
          version: number
        }
        ComputedFields: never
        Insert: {
          activity_definition_id: string
          challenge_moments?: NonNullable<Json>
          created_at?: string
          id?: string
          participant_knowledge?: NonNullable<Json>
          participant_motivations?: NonNullable<Json>
          reveal_conditions?: NonNullable<Json>
          scenario_id: string
          truth?: NonNullable<Json>
          version: number
        }
        Update: {
          activity_definition_id?: string
          challenge_moments?: NonNullable<Json>
          created_at?: string
          id?: string
          participant_knowledge?: NonNullable<Json>
          participant_motivations?: NonNullable<Json>
          reveal_conditions?: NonNullable<Json>
          scenario_id?: string
          truth?: NonNullable<Json>
          version?: number
        }
        Relationships: [
          {
            foreignKeyName: "activity_simulation_truth_activity_definition_id_fkey"
            columns: ["activity_definition_id"]
            isOneToOne: false
            referencedRelation: "activity_definitions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "activity_simulation_truth_scenario_id_fkey"
            columns: ["scenario_id"]
            isOneToOne: false
            referencedRelation: "scenarios"
            referencedColumns: ["id"]
          },
        ]
      }
      assignments: {
        Row: {
          admin_note: string | null
          assigned_by_user_id: string
          assigned_to_user_id: string
          cancelled_at: string | null
          created_at: string
          due_at: string | null
          id: string
          program_id: string
          scenario_id: string
          status: string
        }
        ComputedFields: never
        Insert: {
          admin_note?: string | null
          assigned_by_user_id: string
          assigned_to_user_id: string
          cancelled_at?: string | null
          created_at?: string
          due_at?: string | null
          id?: string
          program_id: string
          scenario_id: string
          status?: string
        }
        Update: {
          admin_note?: string | null
          assigned_by_user_id?: string
          assigned_to_user_id?: string
          cancelled_at?: string | null
          created_at?: string
          due_at?: string | null
          id?: string
          program_id?: string
          scenario_id?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "assignments_program_id_fkey"
            columns: ["program_id"]
            isOneToOne: false
            referencedRelation: "programs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "assignments_scenario_id_fkey"
            columns: ["scenario_id"]
            isOneToOne: false
            referencedRelation: "scenarios"
            referencedColumns: ["id"]
          },
        ]
      }
      engagement_assessments: {
        Row: {
          case_id: string
          completed_at: string | null
          coverage: NonNullable<Json>
          created_at: string
          created_by: string
          error: string | null
          evidence_ids: string[]
          guard_report: Json | null
          id: string
          methodology_version: string
          model: string
          result: Json | null
          rubric_version: string
          status: string
          threshold_status: string
          version: number
        }
        ComputedFields: never
        Insert: {
          case_id: string
          completed_at?: string | null
          coverage?: NonNullable<Json>
          created_at?: string
          created_by?: string
          error?: string | null
          evidence_ids?: string[]
          guard_report?: Json | null
          id?: string
          methodology_version: string
          model: string
          result?: Json | null
          rubric_version: string
          status?: string
          threshold_status: string
          version: number
        }
        Update: {
          case_id?: string
          completed_at?: string | null
          coverage?: NonNullable<Json>
          created_at?: string
          created_by?: string
          error?: string | null
          evidence_ids?: string[]
          guard_report?: Json | null
          id?: string
          methodology_version?: string
          model?: string
          result?: Json | null
          rubric_version?: string
          status?: string
          threshold_status?: string
          version?: number
        }
        Relationships: [
          {
            foreignKeyName: "engagement_assessments_case_id_fkey"
            columns: ["case_id"]
            isOneToOne: false
            referencedRelation: "engagement_cases"
            referencedColumns: ["id"]
          },
        ]
      }
      engagement_authorizations: {
        Row: {
          attested_at: string
          attested_by: string
          basis: string
          case_id: string
          id: string
          statement: string
        }
        ComputedFields: never
        Insert: {
          attested_at?: string
          attested_by?: string
          basis: string
          case_id: string
          id?: string
          statement: string
        }
        Update: {
          attested_at?: string
          attested_by?: string
          basis?: string
          case_id?: string
          id?: string
          statement?: string
        }
        Relationships: [
          {
            foreignKeyName: "engagement_authorizations_case_id_fkey"
            columns: ["case_id"]
            isOneToOne: false
            referencedRelation: "engagement_cases"
            referencedColumns: ["id"]
          },
        ]
      }
      engagement_cases: {
        Row: {
          admin_requirements: NonNullable<Json>
          candidate_ref: string
          created_at: string
          created_by: string
          data_basis: string
          id: string
          label: string
          metadata: NonNullable<Json>
          readiness: NonNullable<Json>
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          admin_requirements?: NonNullable<Json>
          candidate_ref?: string
          created_at?: string
          created_by?: string
          data_basis: string
          id?: string
          label: string
          metadata?: NonNullable<Json>
          readiness?: NonNullable<Json>
          updated_at?: string
        }
        Update: {
          admin_requirements?: NonNullable<Json>
          candidate_ref?: string
          created_at?: string
          created_by?: string
          data_basis?: string
          id?: string
          label?: string
          metadata?: NonNullable<Json>
          readiness?: NonNullable<Json>
          updated_at?: string
        }
        Relationships: []
      }
      engagement_evidence: {
        Row: {
          case_id: string
          created_at: string
          created_by: string
          excluded_at: string | null
          excluded_reason: string | null
          extraction_note: string
          extraction_status: string
          format: string
          id: string
          kind: string
          name: string
          parent_id: string | null
          segments: NonNullable<Json>
          seq: number
          sha256: string
          size_bytes: number
          source_class: string
          storage_path: string | null
          truncated: boolean
        }
        ComputedFields: never
        Insert: {
          case_id: string
          created_at?: string
          created_by?: string
          excluded_at?: string | null
          excluded_reason?: string | null
          extraction_note?: string
          extraction_status: string
          format: string
          id?: string
          kind: string
          name: string
          parent_id?: string | null
          segments?: NonNullable<Json>
          seq: number
          sha256: string
          size_bytes: number
          source_class: string
          storage_path?: string | null
          truncated?: boolean
        }
        Update: {
          case_id?: string
          created_at?: string
          created_by?: string
          excluded_at?: string | null
          excluded_reason?: string | null
          extraction_note?: string
          extraction_status?: string
          format?: string
          id?: string
          kind?: string
          name?: string
          parent_id?: string | null
          segments?: NonNullable<Json>
          seq?: number
          sha256?: string
          size_bytes?: number
          source_class?: string
          storage_path?: string | null
          truncated?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "engagement_evidence_case_id_fkey"
            columns: ["case_id"]
            isOneToOne: false
            referencedRelation: "engagement_cases"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "engagement_evidence_parent_id_fkey"
            columns: ["parent_id"]
            isOneToOne: false
            referencedRelation: "engagement_evidence"
            referencedColumns: ["id"]
          },
        ]
      }
      engagement_reviews: {
        Row: {
          admin_snapshot: NonNullable<Json>
          assessment_id: string | null
          candidate_feedback: string
          case_id: string
          created_at: string
          decision: string
          evidence_request: string
          flag_resolutions: NonNullable<Json>
          id: string
          overrides: NonNullable<Json>
          report: NonNullable<Json>
          reviewer_id: string
          reviewer_name: string
          reviewer_note: string
          signed_off: boolean
        }
        ComputedFields: never
        Insert: {
          admin_snapshot?: NonNullable<Json>
          assessment_id?: string | null
          candidate_feedback?: string
          case_id: string
          created_at?: string
          decision: string
          evidence_request?: string
          flag_resolutions?: NonNullable<Json>
          id?: string
          overrides?: NonNullable<Json>
          report?: NonNullable<Json>
          reviewer_id?: string
          reviewer_name?: string
          reviewer_note?: string
          signed_off?: boolean
        }
        Update: {
          admin_snapshot?: NonNullable<Json>
          assessment_id?: string | null
          candidate_feedback?: string
          case_id?: string
          created_at?: string
          decision?: string
          evidence_request?: string
          flag_resolutions?: NonNullable<Json>
          id?: string
          overrides?: NonNullable<Json>
          report?: NonNullable<Json>
          reviewer_id?: string
          reviewer_name?: string
          reviewer_note?: string
          signed_off?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "engagement_reviews_assessment_id_fkey"
            columns: ["assessment_id"]
            isOneToOne: false
            referencedRelation: "engagement_assessments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "engagement_reviews_case_id_fkey"
            columns: ["case_id"]
            isOneToOne: false
            referencedRelation: "engagement_cases"
            referencedColumns: ["id"]
          },
        ]
      }
      evaluation_jobs: {
        Row: {
          completed_at: string | null
          created_at: string
          error: string | null
          evaluation_id: string | null
          id: string
          lease_token: string | null
          lease_until: string | null
          live_evidence: Json | null
          owner_id: string
          run_count: number
          session_id: string
          status: string
          steps: NonNullable<Json>
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          completed_at?: string | null
          created_at?: string
          error?: string | null
          evaluation_id?: string | null
          id?: string
          lease_token?: string | null
          lease_until?: string | null
          live_evidence?: Json | null
          owner_id: string
          run_count?: number
          session_id: string
          status?: string
          steps?: NonNullable<Json>
          updated_at?: string
        }
        Update: {
          completed_at?: string | null
          created_at?: string
          error?: string | null
          evaluation_id?: string | null
          id?: string
          lease_token?: string | null
          lease_until?: string | null
          live_evidence?: Json | null
          owner_id?: string
          run_count?: number
          session_id?: string
          status?: string
          steps?: NonNullable<Json>
          updated_at?: string
        }
        Relationships: []
      }
      evaluations: {
        Row: {
          ai_detection: Json | null
          ai_section_verdicts: NonNullable<Json>
          coach_feedback: string | null
          created_at: string
          evaluation_architecture: string | null
          gaps: string[]
          id: string
          input_quality_signals: NonNullable<Json>
          internal_notes: string | null
          methodology_skills: Json | null
          overall_summary: string | null
          per_section_overrides: NonNullable<Json>
          raw_response: Json | null
          recommendation: string
          reviewed_at: string | null
          reviewer_decision: string | null
          reviewer_name: string | null
          reviewer_notes: string | null
          scores: NonNullable<Json>
          session_id: string
          soft_skills: Json | null
          strengths: string[]
        }
        ComputedFields: never
        Insert: {
          ai_detection?: Json | null
          ai_section_verdicts?: NonNullable<Json>
          coach_feedback?: string | null
          created_at?: string
          evaluation_architecture?: string | null
          gaps?: string[]
          id?: string
          input_quality_signals?: NonNullable<Json>
          internal_notes?: string | null
          methodology_skills?: Json | null
          overall_summary?: string | null
          per_section_overrides?: NonNullable<Json>
          raw_response?: Json | null
          recommendation?: string
          reviewed_at?: string | null
          reviewer_decision?: string | null
          reviewer_name?: string | null
          reviewer_notes?: string | null
          scores?: NonNullable<Json>
          session_id: string
          soft_skills?: Json | null
          strengths?: string[]
        }
        Update: {
          ai_detection?: Json | null
          ai_section_verdicts?: NonNullable<Json>
          coach_feedback?: string | null
          created_at?: string
          evaluation_architecture?: string | null
          gaps?: string[]
          id?: string
          input_quality_signals?: NonNullable<Json>
          internal_notes?: string | null
          methodology_skills?: Json | null
          overall_summary?: string | null
          per_section_overrides?: NonNullable<Json>
          raw_response?: Json | null
          recommendation?: string
          reviewed_at?: string | null
          reviewer_decision?: string | null
          reviewer_name?: string | null
          reviewer_notes?: string | null
          scores?: NonNullable<Json>
          session_id?: string
          soft_skills?: Json | null
          strengths?: string[]
        }
        Relationships: [
          {
            foreignKeyName: "evaluations_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: true
            referencedRelation: "sessions"
            referencedColumns: ["id"]
          },
        ]
      }
      external_runtime_allowed_hosts: {
        Row: {
          created_at: string
          enabled: boolean
          host_suffix: string
          note: string | null
          platform: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          enabled?: boolean
          host_suffix: string
          note?: string | null
          platform?: string
        }
        Update: {
          created_at?: string
          enabled?: boolean
          host_suffix?: string
          note?: string | null
          platform?: string
        }
        Relationships: []
      }
      interventions: {
        Row: {
          created_at: string
          default_activity_list: Json | null
          id: string
          is_deep_vertical: boolean
          label: string
          long_description: string
          pathway_type: string
          phase: string | null
          short_description: string
          slug: string
          sort_order: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          default_activity_list?: Json | null
          id?: string
          is_deep_vertical?: boolean
          label: string
          long_description?: string
          pathway_type: string
          phase?: string | null
          short_description?: string
          slug: string
          sort_order?: number
          updated_at?: string
        }
        Update: {
          created_at?: string
          default_activity_list?: Json | null
          id?: string
          is_deep_vertical?: boolean
          label?: string
          long_description?: string
          pathway_type?: string
          phase?: string | null
          short_description?: string
          slug?: string
          sort_order?: number
          updated_at?: string
        }
        Relationships: []
      }
      messages: {
        Row: {
          content: string
          created_at: string
          id: string
          phase: string
          role: string
          session_id: string
          stakeholder_name: string | null
        }
        ComputedFields: never
        Insert: {
          content: string
          created_at?: string
          id?: string
          phase?: string
          role: string
          session_id: string
          stakeholder_name?: string | null
        }
        Update: {
          content?: string
          created_at?: string
          id?: string
          phase?: string
          role?: string
          session_id?: string
          stakeholder_name?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "messages_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "sessions"
            referencedColumns: ["id"]
          },
        ]
      }
      program_admins: {
        Row: {
          added_at: string
          added_by: string | null
          program_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          added_at?: string
          added_by?: string | null
          program_id: string
          user_id: string
        }
        Update: {
          added_at?: string
          added_by?: string | null
          program_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "program_admins_program_id_fkey"
            columns: ["program_id"]
            isOneToOne: false
            referencedRelation: "programs"
            referencedColumns: ["id"]
          },
        ]
      }
      program_members: {
        Row: {
          cohort_label: string | null
          display_name: string | null
          invited_by: string | null
          joined_at: string
          program_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          cohort_label?: string | null
          display_name?: string | null
          invited_by?: string | null
          joined_at?: string
          program_id: string
          user_id: string
        }
        Update: {
          cohort_label?: string | null
          display_name?: string | null
          invited_by?: string | null
          joined_at?: string
          program_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "program_members_program_id_fkey"
            columns: ["program_id"]
            isOneToOne: false
            referencedRelation: "programs"
            referencedColumns: ["id"]
          },
        ]
      }
      programs: {
        Row: {
          archived_at: string | null
          created_at: string
          created_by: string | null
          description: string | null
          id: string
          kind: string
          name: string
          slug: string
        }
        ComputedFields: never
        Insert: {
          archived_at?: string | null
          created_at?: string
          created_by?: string | null
          description?: string | null
          id?: string
          kind: string
          name: string
          slug: string
        }
        Update: {
          archived_at?: string | null
          created_at?: string
          created_by?: string | null
          description?: string | null
          id?: string
          kind?: string
          name?: string
          slug?: string
        }
        Relationships: []
      }
      reviewer_supplements: {
        Row: {
          evaluation_id: string
          files: NonNullable<Json>
          id: string
          note: string
          owner_id: string
          request_id: string
          session_id: string
          submitted_at: string
        }
        ComputedFields: never
        Insert: {
          evaluation_id: string
          files?: NonNullable<Json>
          id?: string
          note: string
          owner_id: string
          request_id: string
          session_id: string
          submitted_at?: string
        }
        Update: {
          evaluation_id?: string
          files?: NonNullable<Json>
          id?: string
          note?: string
          owner_id?: string
          request_id?: string
          session_id?: string
          submitted_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "reviewer_supplements_evaluation_id_fkey"
            columns: ["evaluation_id"]
            isOneToOne: false
            referencedRelation: "evaluations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "reviewer_supplements_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: true
            referencedRelation: "sessions"
            referencedColumns: ["id"]
          },
        ]
      }
      scenarios: {
        Row: {
          ambiguity_factors: string[]
          context: string
          created_at: string
          difficulty: string
          id: string
          industry: string
          slug: string
          stakeholders: NonNullable<Json>
          success_definition: string
          success_pressure: string
          summary: string
          system_prompt: string
          title: string
          unrealistic_aspects: string[]
        }
        ComputedFields: never
        Insert: {
          ambiguity_factors?: string[]
          context: string
          created_at?: string
          difficulty?: string
          id?: string
          industry: string
          slug: string
          stakeholders?: NonNullable<Json>
          success_definition?: string
          success_pressure?: string
          summary: string
          system_prompt: string
          title: string
          unrealistic_aspects?: string[]
        }
        Update: {
          ambiguity_factors?: string[]
          context?: string
          created_at?: string
          difficulty?: string
          id?: string
          industry?: string
          slug?: string
          stakeholders?: NonNullable<Json>
          success_definition?: string
          success_pressure?: string
          summary?: string
          system_prompt?: string
          title?: string
          unrealistic_aspects?: string[]
        }
        Relationships: []
      }
      scope_revisions: {
        Row: {
          created_at: string
          evidence_message_ids: string[]
          id: string
          revision: number
          session_id: string
          snapshot: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          evidence_message_ids?: string[]
          id?: string
          revision: number
          session_id: string
          snapshot: NonNullable<Json>
        }
        Update: {
          created_at?: string
          evidence_message_ids?: string[]
          id?: string
          revision?: number
          session_id?: string
          snapshot?: NonNullable<Json>
        }
        Relationships: [
          {
            foreignKeyName: "scope_revisions_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "sessions"
            referencedColumns: ["id"]
          },
        ]
      }
      scope_submissions: {
        Row: {
          assessment: Json | null
          feedback: Json | null
          id: string
          locked_at: string | null
          revision: number
          session_id: string
          submitted_at: string
        }
        ComputedFields: never
        Insert: {
          assessment?: Json | null
          feedback?: Json | null
          id?: string
          locked_at?: string | null
          revision: number
          session_id: string
          submitted_at?: string
        }
        Update: {
          assessment?: Json | null
          feedback?: Json | null
          id?: string
          locked_at?: string | null
          revision?: number
          session_id?: string
          submitted_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "scope_submissions_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "sessions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "scope_submissions_session_id_revision_fkey"
            columns: ["session_id", "revision"]
            isOneToOne: false
            referencedRelation: "scope_revisions"
            referencedColumns: ["session_id", "revision"]
          },
        ]
      }
      sessions: {
        Row: {
          alignment_workspace: Json | null
          application_canvas: Json | null
          archived_at: string | null
          assignment_id: string | null
          candidate_email: string
          candidate_name: string
          chosen_intervention_slug: string | null
          completed_at: string | null
          created_at: string
          custom_practice_request: string | null
          custom_practice_snapshot: Json | null
          decision: string | null
          dialogue_commitments: string | null
          engagement_brief: NonNullable<Json>
          evidence_gathering_plan: Json | null
          framing_notes: string | null
          id: string
          intervention_committed_at: string | null
          intervention_rationale: string | null
          intervention_recommendation: string | null
          methodology_choice: string | null
          methodology_rationale: string | null
          owner_id: string | null
          pause_justification: Json | null
          playbook_activity_run: Json | null
          playbook_application: Json | null
          playbook_extracted: Json | null
          playbook_facilitation_plan: Json | null
          playbook_interpretation: Json | null
          playbook_pdf_path: string | null
          playbook_suggestions: NonNullable<Json>
          scenario_id: string | null
          scope_revision: number
          status: string
          submission_requested_at: string | null
          working_session_skip: Json | null
        }
        ComputedFields: never
        Insert: {
          alignment_workspace?: Json | null
          application_canvas?: Json | null
          archived_at?: string | null
          assignment_id?: string | null
          candidate_email: string
          candidate_name: string
          chosen_intervention_slug?: string | null
          completed_at?: string | null
          created_at?: string
          custom_practice_request?: string | null
          custom_practice_snapshot?: Json | null
          decision?: string | null
          dialogue_commitments?: string | null
          engagement_brief?: NonNullable<Json>
          evidence_gathering_plan?: Json | null
          framing_notes?: string | null
          id?: string
          intervention_committed_at?: string | null
          intervention_rationale?: string | null
          intervention_recommendation?: string | null
          methodology_choice?: string | null
          methodology_rationale?: string | null
          owner_id?: string | null
          pause_justification?: Json | null
          playbook_activity_run?: Json | null
          playbook_application?: Json | null
          playbook_extracted?: Json | null
          playbook_facilitation_plan?: Json | null
          playbook_interpretation?: Json | null
          playbook_pdf_path?: string | null
          playbook_suggestions?: NonNullable<Json>
          scenario_id?: string | null
          scope_revision?: number
          status?: string
          submission_requested_at?: string | null
          working_session_skip?: Json | null
        }
        Update: {
          alignment_workspace?: Json | null
          application_canvas?: Json | null
          archived_at?: string | null
          assignment_id?: string | null
          candidate_email?: string
          candidate_name?: string
          chosen_intervention_slug?: string | null
          completed_at?: string | null
          created_at?: string
          custom_practice_request?: string | null
          custom_practice_snapshot?: Json | null
          decision?: string | null
          dialogue_commitments?: string | null
          engagement_brief?: NonNullable<Json>
          evidence_gathering_plan?: Json | null
          framing_notes?: string | null
          id?: string
          intervention_committed_at?: string | null
          intervention_rationale?: string | null
          intervention_recommendation?: string | null
          methodology_choice?: string | null
          methodology_rationale?: string | null
          owner_id?: string | null
          pause_justification?: Json | null
          playbook_activity_run?: Json | null
          playbook_application?: Json | null
          playbook_extracted?: Json | null
          playbook_facilitation_plan?: Json | null
          playbook_interpretation?: Json | null
          playbook_pdf_path?: string | null
          playbook_suggestions?: NonNullable<Json>
          scenario_id?: string | null
          scope_revision?: number
          status?: string
          submission_requested_at?: string | null
          working_session_skip?: Json | null
        }
        Relationships: [
          {
            foreignKeyName: "sessions_assignment_id_fkey"
            columns: ["assignment_id"]
            isOneToOne: false
            referencedRelation: "assignments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sessions_scenario_id_fkey"
            columns: ["scenario_id"]
            isOneToOne: false
            referencedRelation: "scenarios"
            referencedColumns: ["id"]
          },
        ]
      }
      stakeholder_states: {
        Row: {
          created_at: string
          engagement: Database["public"]["Enums"]["stakeholder_engagement"]
          guardedness: Database["public"]["Enums"]["stakeholder_guardedness"]
          id: string
          reasoning: string
          session_id: string
          stakeholder_id: string
          trust: Database["public"]["Enums"]["stakeholder_trust"]
          turn_index: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          engagement: Database["public"]["Enums"]["stakeholder_engagement"]
          guardedness: Database["public"]["Enums"]["stakeholder_guardedness"]
          id?: string
          reasoning?: string
          session_id: string
          stakeholder_id: string
          trust: Database["public"]["Enums"]["stakeholder_trust"]
          turn_index: number
        }
        Update: {
          created_at?: string
          engagement?: Database["public"]["Enums"]["stakeholder_engagement"]
          guardedness?: Database["public"]["Enums"]["stakeholder_guardedness"]
          id?: string
          reasoning?: string
          session_id?: string
          stakeholder_id?: string
          trust?: Database["public"]["Enums"]["stakeholder_trust"]
          turn_index?: number
        }
        Relationships: [
          {
            foreignKeyName: "stakeholder_states_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "sessions"
            referencedColumns: ["id"]
          },
        ]
      }
      team_activity_configs: {
        Row: {
          activity_key: string
          activity_steps: NonNullable<Json>
          created_at: string
          exercise_label: string
          expected_duration_minutes: number
          id: string
          instructions: string
          intervention_slug: string
          methodology_approved: boolean
          participants: NonNullable<Json>
          poc: boolean
          scenario_id: string
          status: string
          title: string
          truth: NonNullable<Json>
          version: number
        }
        ComputedFields: never
        Insert: {
          activity_key: string
          activity_steps?: NonNullable<Json>
          created_at?: string
          exercise_label: string
          expected_duration_minutes: number
          id?: string
          instructions: string
          intervention_slug: string
          methodology_approved?: boolean
          participants?: NonNullable<Json>
          poc?: boolean
          scenario_id: string
          status?: string
          title: string
          truth?: NonNullable<Json>
          version: number
        }
        Update: {
          activity_key?: string
          activity_steps?: NonNullable<Json>
          created_at?: string
          exercise_label?: string
          expected_duration_minutes?: number
          id?: string
          instructions?: string
          intervention_slug?: string
          methodology_approved?: boolean
          participants?: NonNullable<Json>
          poc?: boolean
          scenario_id?: string
          status?: string
          title?: string
          truth?: NonNullable<Json>
          version?: number
        }
        Relationships: [
          {
            foreignKeyName: "team_activity_configs_scenario_id_fkey"
            columns: ["scenario_id"]
            isOneToOne: false
            referencedRelation: "scenarios"
            referencedColumns: ["id"]
          },
        ]
      }
      user_roles: {
        Row: {
          created_at: string
          id: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id?: string
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      activity_runtime_test_allowed: {
        Args: { _candidate: string; _session: string }
        Returns: boolean
      }
      append_activity_event: {
        Args: {
          _ambiguity?: boolean
          _artifact?: Json
          _confidence?: string
          _content: string
          _expected_revision?: number
          _request: string
          _run: string
          _type: string
        }
        Returns: string
      }
      append_team_events: {
        Args: {
          _events: Json
          _internal?: Json
          _participant_state?: Json
          _request: string
          _run: string
        }
        Returns: Json
      }
      append_team_work_turn: {
        Args: {
          _artifact?: Json
          _candidate: string
          _events: Json
          _expected_revision: number
          _expected_sequence: number
          _identity: Json
          _internal?: Json
          _participant_state?: Json
          _request: string
          _run: string
        }
        Returns: Json
      }
      connect_strategyzer_playbook: {
        Args: {
          _confirm_name: boolean
          _confirm_playbook: boolean
          _confirm_project: boolean
          _host: string
          _launch_url: string
          _playbook_title?: string
          _project_name?: string
          _request: string
          _run: string
          _supplied_url: string
        }
        Returns: string
      }
      engagement_assessment_capability: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
      insert_activity_run_event: {
        Args: {
          _actor: string
          _content: string
          _metadata: Json
          _payload: Json
          _request: string
          _run: string
        }
        Returns: string
      }
      is_program_admin: {
        Args: { _program_id: string; _user_id: string }
        Returns: boolean
      }
      is_program_member: {
        Args: { _program_id: string; _user_id: string }
        Returns: boolean
      }
      private_practice_access: { Args: { _session: string }; Returns: boolean }
      private_practice_capability: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      record_strategyzer_launch: {
        Args: { _request: string; _run: string }
        Returns: string
      }
      refresh_assignment_status: {
        Args: { _assignment_id: string }
        Returns: undefined
      }
      resolve_team_work_sources: {
        Args: { _run: string; _state: Json }
        Returns: Json
      }
      reviewer_materials_capability: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      session_progress_rank: { Args: { _status: string }; Returns: number }
      set_my_session_archived: {
        Args: { _archived: boolean; _session_id: string }
        Returns: undefined
      }
      standardized_session: { Args: { _session: string }; Returns: boolean }
      start_activity_run: {
        Args: { _definition: string; _request: string; _session: string }
        Returns: string
      }
      start_private_practice: {
        Args: { _draft: Json; _request: string }
        Returns: Json
      }
      start_strategyzer_run: {
        Args: { _request: string; _session: string }
        Returns: string
      }
      submit_reviewer_materials: {
        Args: {
          _files: Json
          _note: string
          _owner: string
          _request: string
          _session: string
        }
        Returns: Json
      }
      valid_private_practice_draft: { Args: { d: Json }; Returns: boolean }
    }
    Enums: {
      app_role: "admin" | "reviewer" | "user"
      stakeholder_engagement: "low" | "medium" | "high"
      stakeholder_guardedness: "open" | "measured" | "guarded"
      stakeholder_trust: "low" | "medium" | "high"
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {
      app_role: ["admin", "reviewer", "user"],
      stakeholder_engagement: ["low", "medium", "high"],
      stakeholder_guardedness: ["open", "measured", "guarded"],
      stakeholder_trust: ["low", "medium", "high"],
    },
  },
} as const
